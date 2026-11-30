import {
  ALLOWED_FOTO_MIME_TYPES,
  CAMISAS_ENDPOINT,
  CLIENT_FOTO_TIMEOUT_MS,
  FOTO_MAX_BYTES,
  type FotoMimeType,
  type FotoUploadResponse,
  type FotosServiceResponse,
  type PreparedFotoFile,
} from '../types/camisas';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_IHDR = [0x49, 0x48, 0x44, 0x52] as const;
const JPEG_SOI = [0xff, 0xd8, 0xff] as const;
const JPEG_EOI = [0xff, 0xd9] as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFotoMimeType(value: unknown): value is FotoMimeType {
  return (
    typeof value === 'string' &&
    (ALLOWED_FOTO_MIME_TYPES as ReadonlyArray<string>).includes(value)
  );
}

function normalizeDeclaredMime(rawType: string): FotoMimeType | 'other' | null {
  const clean = rawType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (clean.length === 0) {
    return null;
  }
  if (
    clean === 'image/jpeg' ||
    clean === 'image/jpg' ||
    clean === 'image/pjpeg'
  ) {
    return 'image/jpeg';
  }
  if (clean === 'image/png') {
    return 'image/png';
  }
  return 'other';
}

function isJsonContentType(contentTypeHeader: string | null): boolean {
  if (!contentTypeHeader) {
    return false;
  }
  const mediaType = contentTypeHeader.split(';', 1)[0]?.trim().toLowerCase();
  return (
    mediaType === 'application/json' ||
    (mediaType !== undefined && mediaType.endsWith('+json'))
  );
}

function createAbortError(): DOMException {
  return new DOMException(
    'A operação de fotografia foi cancelada.',
    'AbortError',
  );
}

export function isValidCamisaFotoId(camisaId: number): boolean {
  return Number.isInteger(camisaId) && camisaId >= 1;
}

export function getCamisaFotoUrl(camisaId: number, version?: number): string {
  const base = `${CAMISAS_ENDPOINT}/${camisaId}/foto`;
  if (version !== undefined && version > 0) {
    return `${base}?v=${version}`;
  }
  return base;
}

export function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace('.', ',')} KiB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MiB`;
}

export function detectFotoMimeFromSlices(
  head: Uint8Array,
  tail: Uint8Array,
  totalBytes: number,
): FotoMimeType | null {
  if (totalBytes <= 0 || head.length === 0) {
    return null;
  }
  if (
    totalBytes >= 24 &&
    head.length >= 16 &&
    PNG_SIGNATURE.every((byte, idx) => head[idx] === byte) &&
    PNG_IHDR.every((byte, idx) => head[12 + idx] === byte)
  ) {
    return 'image/png';
  }
  if (
    totalBytes >= 6 &&
    head.length >= 3 &&
    tail.length >= 2 &&
    JPEG_SOI.every((byte, idx) => head[idx] === byte) &&
    tail[tail.length - 2] === JPEG_EOI[0] &&
    tail[tail.length - 1] === JPEG_EOI[1]
  ) {
    return 'image/jpeg';
  }
  return null;
}

export function detectFotoMimeByBytes(bytes: Uint8Array): FotoMimeType | null {
  return detectFotoMimeFromSlices(
    bytes.subarray(0, 24),
    bytes.subarray(Math.max(0, bytes.length - 2)),
    bytes.length,
  );
}

async function readMagicSlices(
  blob: Blob,
): Promise<{ readonly head: Uint8Array; readonly tail: Uint8Array }> {
  const headSlice = blob.slice(0, Math.min(24, blob.size));
  const tailStart = Math.max(0, blob.size - 2);
  const tailSlice = blob.slice(tailStart, blob.size);
  const [headBuf, tailBuf] = await Promise.all([
    headSlice.arrayBuffer(),
    tailSlice.arrayBuffer(),
  ]);
  return {
    head: new Uint8Array(headBuf),
    tail: new Uint8Array(tailBuf),
  };
}

function loadImageInBrowser(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        reject(new Error('Dimensões inválidas na imagem decodificada.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Falha ao decodificar a imagem no navegador.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: FotoMimeType,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (result) => {
        resolve(result);
      },
      mimeType,
      quality,
    );
  });
}

async function compressImageLocally(
  image: HTMLImageElement,
  preferredMime: FotoMimeType,
): Promise<{
  readonly blob: Blob;
  readonly contentType: FotoMimeType;
  readonly width: number;
  readonly height: number;
} | null> {
  const maxDim = Math.max(image.naturalWidth, image.naturalHeight);
  const edgeTargets = [1600, 1280, 1024, 800];
  const jpegQualities = [0.86, 0.76, 0.65, 0.52];

  const attemptEncode = async (
    targetEdge: number,
    mime: FotoMimeType,
    quality?: number,
  ): Promise<{
    readonly blob: Blob;
    readonly contentType: FotoMimeType;
    readonly width: number;
    readonly height: number;
  } | null> => {
    const scale = maxDim > targetEdge ? targetEdge / maxDim : 1;
    const targetWidth = Math.max(1, Math.round(image.naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      return null;
    }
    if (mime === 'image/jpeg') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, targetWidth, targetHeight);
    }
    context.drawImage(image, 0, 0, targetWidth, targetHeight);
    const encoded = await canvasToBlob(canvas, mime, quality);
    if (!encoded || encoded.size <= 0 || encoded.size > FOTO_MAX_BYTES) {
      return null;
    }
    const slices = await readMagicSlices(encoded);
    const verifiedMime = detectFotoMimeFromSlices(
      slices.head,
      slices.tail,
      encoded.size,
    );
    if (verifiedMime !== mime) {
      return null;
    }
    return {
      blob: encoded,
      contentType: mime,
      width: targetWidth,
      height: targetHeight,
    };
  };

  if (preferredMime === 'image/png') {
    for (const edge of [1280, 960, 720]) {
      const pngResult = await attemptEncode(edge, 'image/png');
      if (pngResult) {
        return pngResult;
      }
    }
  }

  for (const edge of edgeTargets) {
    for (const quality of jpegQualities) {
      const jpegResult = await attemptEncode(edge, 'image/jpeg', quality);
      if (jpegResult) {
        return jpegResult;
      }
    }
  }

  return null;
}

export async function prepararArquivoFoto(
  file: File,
): Promise<
  | { readonly ok: true; readonly data: PreparedFotoFile }
  | { readonly ok: false; readonly message: string }
> {
  if (file.size <= 0) {
    return {
      ok: false,
      message:
        'O arquivo selecionado está vazio (0 bytes). Selecione uma imagem JPEG ou PNG válida.',
    };
  }

  const declaredMime = normalizeDeclaredMime(file.type);
  if (declaredMime === 'other') {
    return {
      ok: false,
      message: `Formato não aceito (${file.type}). Envie exclusivamente uma imagem JPEG (.jpg/.jpeg) ou PNG (.png).`,
    };
  }

  let slices: { readonly head: Uint8Array; readonly tail: Uint8Array };
  try {
    slices = await readMagicSlices(file);
  } catch {
    return {
      ok: false,
      message:
        'Não foi possível ler os bytes do arquivo selecionado no navegador.',
    };
  }

  const detectedMime = detectFotoMimeFromSlices(
    slices.head,
    slices.tail,
    file.size,
  );
  if (!detectedMime) {
    return {
      ok: false,
      message:
        'Assinatura binária inválida ou arquivo corrompido. Envie apenas JPEG ou PNG autêntico (SVG, GIF e HTML são bloqueados).',
    };
  }

  if (declaredMime !== null && declaredMime !== detectedMime) {
    return {
      ok: false,
      message: `A assinatura binária (${detectedMime}) não corresponde ao tipo declarado (${file.type}).`,
    };
  }

  let decodedImage: HTMLImageElement;
  try {
    decodedImage = await loadImageInBrowser(file);
  } catch {
    return {
      ok: false,
      message:
        'O navegador não conseguiu decodificar este arquivo como imagem JPEG ou PNG íntegra. Escolha outro arquivo.',
    };
  }

  if (file.size <= FOTO_MAX_BYTES) {
    return {
      ok: true,
      data: {
        blob: file,
        contentType: detectedMime,
        bytes: file.size,
        originalBytes: file.size,
        width: decodedImage.naturalWidth,
        height: decodedImage.naturalHeight,
        compressedLocally: false,
        fileName: file.name,
      },
    };
  }

  const compressed = await compressImageLocally(decodedImage, detectedMime);
  if (!compressed) {
    return {
      ok: false,
      message: `A imagem (${formatBytesLabel(file.size)}) excede o limite de 2 MiB (2.097.152 bytes) mesmo após tentativa de redimensionamento local no navegador. Selecione um arquivo menor.`,
    };
  }

  return {
    ok: true,
    data: {
      blob: compressed.blob,
      contentType: compressed.contentType,
      bytes: compressed.blob.size,
      originalBytes: file.size,
      width: compressed.width,
      height: compressed.height,
      compressedLocally: true,
      fileName: file.name,
    },
  };
}

async function readJsonSafely(response: Response): Promise<{
  readonly ok: boolean;
  readonly body: unknown;
}> {
  if (!isJsonContentType(response.headers.get('content-type'))) {
    return { ok: false, body: null };
  }
  try {
    const body: unknown = await response.json();
    return { ok: true, body };
  } catch {
    return { ok: false, body: null };
  }
}

function parseFotoUploadResponse(value: unknown): FotoUploadResponse | null {
  if (!isPlainRecord(value)) {
    return null;
  }
  const { camisa_id, content_type, bytes } = value;
  if (
    typeof camisa_id !== 'number' ||
    !Number.isInteger(camisa_id) ||
    camisa_id <= 0 ||
    !isFotoMimeType(content_type) ||
    typeof bytes !== 'number' ||
    !Number.isInteger(bytes) ||
    bytes <= 0 ||
    bytes > FOTO_MAX_BYTES
  ) {
    return null;
  }
  return { camisa_id, content_type, bytes };
}

function extractApiErrorMessage(value: unknown): string | null {
  if (!isPlainRecord(value)) {
    return null;
  }
  return typeof value.message === 'string' && value.message.trim().length > 0
    ? value.message.trim()
    : null;
}

function isDbUnavailablePayload(value: unknown): boolean {
  return isPlainRecord(value) && value.error === 'DB_UNAVAILABLE';
}

function isNotFoundPayload(value: unknown): boolean {
  return isPlainRecord(value) && value.error === 'NOT_FOUND';
}

export async function enviarFotoCamisa(
  camisaId: number,
  prepared: PreparedFotoFile,
  options?: { readonly signal?: AbortSignal },
): Promise<FotosServiceResponse<FotoUploadResponse>> {
  if (!isValidCamisaFotoId(camisaId)) {
    return {
      ok: false,
      kind: 'validation_error',
      httpStatus: null,
      message: 'Identificador inválido de camisa para envio de fotografia.',
    };
  }
  if (prepared.bytes <= 0 || prepared.bytes > FOTO_MAX_BYTES) {
    return {
      ok: false,
      kind: 'payload_too_large',
      httpStatus: null,
      message:
        'O arquivo deve ter entre 1 byte e 2 MiB (2.097.152 bytes) antes do envio.',
    };
  }
  const externalSignal = options?.signal;
  if (externalSignal?.aborted) {
    throw createAbortError();
  }
  const controller = new AbortController();
  let timedOut = false;
  const handleExternalAbort = (): void => {
    controller.abort();
  };
  externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_FOTO_TIMEOUT_MS);

  const endpoint = getCamisaFotoUrl(camisaId);

  try {
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': prepared.contentType,
      },
      body: prepared.blob,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'manual',
      signal: controller.signal,
    });

    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400)
    ) {
      return {
        ok: false,
        kind: 'network_error',
        httpStatus: null,
        message: `Redirecionamento inesperado ao enviar foto para ${endpoint}.`,
      };
    }

    if (response.status === 200) {
      const parsedJson = await readJsonSafely(response);
      if (!parsedJson.ok) {
        return {
          ok: false,
          kind: 'invalid_payload',
          httpStatus: 200,
          message:
            'A resposta ao envio de foto não retornou JSON válido (verifique o proxy da API).',
        };
      }
      const data = parseFotoUploadResponse(parsedJson.body);
      if (!data) {
        return {
          ok: false,
          kind: 'invalid_payload',
          httpStatus: 200,
          message:
            'A API retornou metadados incompatíveis com o contrato de foto.',
        };
      }
      return {
        ok: true,
        data,
        httpStatus: 200,
      };
    }

    const parsedError = await readJsonSafely(response);
    const serverMsg = parsedError.ok
      ? extractApiErrorMessage(parsedError.body)
      : null;

    if (response.status === 413) {
      return {
        ok: false,
        kind: 'payload_too_large',
        httpStatus: 413,
        message:
          serverMsg ??
          'A imagem foi recusada pelo servidor por exceder o limite de 2 MiB (HTTP 413).',
      };
    }

    if (response.status === 415) {
      return {
        ok: false,
        kind: 'unsupported_media_type',
        httpStatus: 415,
        message:
          serverMsg ??
          'A imagem foi recusada pelo servidor por formato ou assinatura inválida (HTTP 415; apenas JPEG/PNG).',
      };
    }

    if (response.status === 404) {
      if (parsedError.ok && isNotFoundPayload(parsedError.body)) {
        return {
          ok: false,
          kind: 'not_found',
          httpStatus: 404,
          message: `Camisa #${camisaId} não encontrada ou rota de foto indisponível (HTTP 404).`,
        };
      }
      return {
        ok: false,
        kind: 'not_found',
        httpStatus: 404,
        message: `Rota ${endpoint} não encontrada (HTTP 404). Verifique se o proxy da Fase C já inclui /api/v1/camisas/{id}/foto.`,
      };
    }

    if (response.status === 422) {
      return {
        ok: false,
        kind: 'validation_error',
        httpStatus: 422,
        message: `Identificador #${camisaId} rejeitado pela validação do servidor (HTTP 422).`,
      };
    }

    if (response.status === 503) {
      if (parsedError.ok && isDbUnavailablePayload(parsedError.body)) {
        return {
          ok: false,
          kind: 'db_unavailable',
          httpStatus: 503,
          message:
            'Banco de dados indisponível (HTTP 503 — DB_UNAVAILABLE). Os registros existentes foram preservados.',
        };
      }
      return {
        ok: false,
        kind: 'http_error',
        httpStatus: 503,
        message: `Serviço indisponível (HTTP 503) ao salvar foto em ${endpoint}.`,
      };
    }

    return {
      ok: false,
      kind: 'http_error',
      httpStatus: response.status,
      message: `Falha ao enviar fotografia para ${endpoint} (HTTP ${response.status}).`,
    };
  } catch {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        httpStatus: null,
        message: `Tempo limite do cliente (${CLIENT_FOTO_TIMEOUT_MS} ms) atingido ao enviar a fotografia.`,
      };
    }
    return {
      ok: false,
      kind: 'network_error',
      httpStatus: null,
      message: `Não foi possível conectar a ${endpoint} na mesma origem. Verifique se a API FastAPI está ativa.`,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

export async function removerFotoCamisa(
  camisaId: number,
  options?: { readonly signal?: AbortSignal },
): Promise<FotosServiceResponse<void>> {
  if (!isValidCamisaFotoId(camisaId)) {
    return {
      ok: false,
      kind: 'validation_error',
      httpStatus: null,
      message: 'Identificador inválido de camisa para remoção de fotografia.',
    };
  }
  const externalSignal = options?.signal;
  if (externalSignal?.aborted) {
    throw createAbortError();
  }
  const controller = new AbortController();
  let timedOut = false;
  const handleExternalAbort = (): void => {
    controller.abort();
  };
  externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_FOTO_TIMEOUT_MS);

  const endpoint = getCamisaFotoUrl(camisaId);

  try {
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'manual',
      signal: controller.signal,
    });

    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400)
    ) {
      return {
        ok: false,
        kind: 'network_error',
        httpStatus: null,
        message: `Redirecionamento inesperado ao remover foto em ${endpoint}.`,
      };
    }

    if (response.status === 204) {
      return {
        ok: true,
        data: undefined,
        httpStatus: 204,
      };
    }

    const parsedError = await readJsonSafely(response);

    if (response.status === 404) {
      if (parsedError.ok && isNotFoundPayload(parsedError.body)) {
        return {
          ok: false,
          kind: 'not_found',
          httpStatus: 404,
          message: `Fotografia ou camisa #${camisaId} não encontrada (HTTP 404).`,
        };
      }
      return {
        ok: false,
        kind: 'not_found',
        httpStatus: 404,
        message: `Rota ${endpoint} não encontrada (HTTP 404). Verifique se o proxy da Fase C está conectado.`,
      };
    }

    if (response.status === 422) {
      return {
        ok: false,
        kind: 'validation_error',
        httpStatus: 422,
        message: `Identificador #${camisaId} inválido para remoção de fotografia (HTTP 422).`,
      };
    }

    if (response.status === 503) {
      if (parsedError.ok && isDbUnavailablePayload(parsedError.body)) {
        return {
          ok: false,
          kind: 'db_unavailable',
          httpStatus: 503,
          message:
            'Banco de dados indisponível (HTTP 503 — DB_UNAVAILABLE). A camisa foi preservada.',
        };
      }
      return {
        ok: false,
        kind: 'http_error',
        httpStatus: 503,
        message: `Serviço indisponível (HTTP 503) ao remover foto em ${endpoint}.`,
      };
    }

    return {
      ok: false,
      kind: 'http_error',
      httpStatus: response.status,
      message: `Falha ao remover fotografia em ${endpoint} (HTTP ${response.status}).`,
    };
  } catch {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        httpStatus: null,
        message: `Tempo limite do cliente (${CLIENT_FOTO_TIMEOUT_MS} ms) atingido ao remover a fotografia.`,
      };
    }
    return {
      ok: false,
      kind: 'network_error',
      httpStatus: null,
      message: `Não foi possível conectar a ${endpoint} na mesma origem. Verifique se o backend está em execução.`,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}
