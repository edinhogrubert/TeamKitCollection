# Operação da release TeamKitCollection

## Responsabilidade e gates

AGT-003 prepara os artefatos; AGT-002 revisa o pacote em P07; HUMAN-001 é o único operador da VM e somente executa após autorização P08 específica. Nenhum comando desta página é evidência de execução por si só.

Antes da P08, registrar:

1. revisão Git integral da release;
2. SHA-256 de `install.sh` e `release-manifest.json` nessa revisão;
3. alvo Ubuntu 24.04 amd64 e recursos mínimos;
4. autorização de rede para GitHub/Docker/PyPI/npm e, se necessário, bootstrap privilegiado;
5. destino de backup externo gratuito sob controle humano;
6. janela de operação, critério de parada e ausência de cobrança futura.

Parar se qualquer hash divergir, revisão não for integral, custo não for zero, host não for o alvo aprovado, Docker existente for incompatível, diretório/projeto não for reconhecido, porta estiver ocupada por outro processo ou houver risco a dados preexistentes.

## Bootstrap e instalação

Os valores fixados são publicados na entrega P06-IMP/P07. Depois de preenchê-los, baixar instalador e manifesto da mesma revisão, verificar ambos antes de executar e chamar `install.sh install` conforme o README.

Em VM limpa sem Docker, `--bootstrap-docker`:

- instala pré-requisitos do Ubuntu oficial;
- obtém a chave do repositório Docker por HTTPS e exige o fingerprint `9DC858229FC7DD38854AE2D88D81803C0EBFCD88`;
- recusa keyring/repositório existente divergente;
- instala `docker-ce`, CLI, containerd, buildx e Compose plugin do repositório oficial;
- habilita/inicia somente o serviço Docker;
- não adiciona grupo `docker`, não altera firewall e não atualiza Docker existente.

Sem `curl`, o operador deve instalar previamente `curl` e certificados a partir do repositório oficial Ubuntu. Não há método alternativo por pipe ou arquivo não verificado.

O instalador adquire o tarball da mesma revisão integral, compara o manifesto fornecido com o interno, verifica cada arquivo crítico, constrói as imagens, inicia PostgreSQL, aplica migrações, inicia API/gateway e executa readiness. A promoção só ocorre após sucesso; reexecução com a mesma revisão preserva segredo, volume e configuração.

## Acesso privado

Na própria VM, abrir `http://127.0.0.1:4173`. Em outra máquina, criar túnel autenticado:

```bash
ssh -N -L 4173:127.0.0.1:4173 usuario@vm
```

Depois abrir `http://127.0.0.1:4173` no navegador local. Não substituir `127.0.0.1` por `0.0.0.0`, IP de LAN ou IP público neste corte.

## Comandos cotidianos

```bash
TKC_ROOT="$HOME/.local/share/teamkitcollection-release"
bash "$TKC_ROOT/current/install.sh" status
bash "$TKC_ROOT/current/install.sh" logs
bash "$TKC_ROOT/current/install.sh" stop
bash "$TKC_ROOT/current/install.sh" start
bash "$TKC_ROOT/current/install.sh" restart
bash "$TKC_ROOT/current/install.sh" verify
```

Quando o usuário não tem acesso direto ao daemon, os scripts detectam e usam `sudo docker` sem modificar grupos. `logs` limita a saída aos 200 eventos recentes dos três serviços; ainda assim, sanitizar antes de publicar evidências.

## Atualização e rollback

Atualização usa o mesmo comando de instalação com uma nova revisão integral e novos hashes. O instalador mantém cada revisão em `releases/<SHA>`, preserva configuração/volume e aplica somente migrações aditivas. Se build, migração ou readiness falhar, não promove o link `current`; tenta retornar os containers da aplicação anterior quando compatível e preserva o banco para diagnóstico.

Rollback de aplicação exige que a revisão anterior já esteja instalada:

```bash
bash "$TKC_ROOT/current/install.sh" rollback --to-ref SHA_INTEGRAL_ANTERIOR
```

O rollback não faz downgrade de schema. Se uma release futura introduzir mudança incompatível, restaurar backup em projeto novo; nunca aplicar `down -v`, `docker volume rm`, `DROP DATABASE` ou restore sobre o volume principal.

## Backup

Política padrão: executar semanalmente e reter quatro cópias verificadas. O destino deve estar em disco externo ou outro host, não apenas em caminho diferente do mesmo disco/VM. O operador confirma essa independência; o script não consegue prová-la fisicamente.

```bash
"$TKC_ROOT/current/scripts/release/backup.sh" \
  --env-file "$TKC_ROOT/config/release.env" \
  --destination /mnt/backup-externo/teamkitcollection \
  --confirm-external DESTINO_EXTERNO \
  --retention-count 4
```

O dump custom do PostgreSQL inclui schema, dados, fotos BYTEA e sequências. Métricas e SHA-256 das fotos são comparados antes/depois; se houver escrita concorrente, o backup é descartado para repetição em janela estável. O manifesto registra contagens, máximo ID, sequência, hashes, tamanho e SHA-256 do dump, sem senha.

## Restore isolado

O restore exige diretório inexistente, projeto iniciado por `teamkitcollection-restore-`, porta alternativa e confirmação explícita. O script cria novo volume, recusa schema preexistente, verifica o hash, restaura, compara contagens/IDs/fotos/sequência, insere e remove uma sonda sintética e deixa o ambiente isolado em execução para inspeção.

```bash
"$TKC_ROOT/current/scripts/release/restore.sh" \
  --backup /mnt/backup-externo/teamkitcollection/ARQUIVO.dump \
  --target-root /srv/teamkitcollection-restore-ensaio \
  --target-project teamkitcollection-restore-ensaio \
  --target-port 4273 \
  --confirm RESTAURAR
```

Não usar o projeto `teamkitcollection-release` como destino. A homologação de recuperação requer segunda VM ou equivalente realmente independente do disco original.

## Reboot e recuperação parcial

Os serviços usam `restart: unless-stopped`. Depois de reboot humano:

1. executar `status`;
2. confirmar `/api/health` HTTP 200;
3. atualizar a página e conferir registros/fotos;
4. executar `verify` somente leitura;
5. registrar versões Docker/Compose, revisão, RCs e resultados sanitizados.

Se PostgreSQL não ficar healthy, não recriar volume. Consultar `logs`, confirmar espaço em disco/configuração e corrigir a causa. Se migração falhar, não iniciar nova versão da aplicação nem apagar banco. Se gateway retornar 502/504, verificar backend e schema. Repetir o instalador é permitido após corrigir a causa porque as etapas são idempotentes.

## Encerramento seguro

`stop` preserva tudo. Remoção definitiva de containers, imagens, diretórios ou volumes não faz parte desta release e exige plano/autorização destrutiva própria com backup restaurável comprovado.
