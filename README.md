# Temporizador de Estudo

Temporizador Pomodoro em **React + TypeScript + Vite**, em português europeu,
com durações configuráveis, registo diário de sessões e histórico dos últimos
7 dias - tudo guardado localmente no navegador, sem conta e sem servidor.

**Demo:** https://temporizador-estudo-16alves02.vercel.app

![Vista desktop](https://temporizador-estudo-16alves02.vercel.app/screenshot-desktop.png)

![Vista mobile](https://temporizador-estudo-16alves02.vercel.app/screenshot-mobile.png)

## O problema

Estudar durante horas seguidas sem pausas rende menos do que parece: a atenção
cai, o cansaço acumula e é fácil perder a noção do tempo. A técnica Pomodoro
resolve isto com blocos curtos de foco intercalados com pausas, mas muitas
aplicações do género ou são demasiado simples (um contador que deriva quando o
separador fica em segundo plano) ou demasiado pesadas (contas, subscrições,
sincronização). Este projeto é o meio-termo: um temporizador fiável, com um
registo honesto do que foi realmente estudado, que funciona offline depois de
carregado e não envia dados para lado nenhum.

## Funcionalidades

- **Ciclo Pomodoro completo** - foco, pausa curta e pausa longa, com o número
  de ciclos até à pausa longa configurável (por omissão: 25 / 5 / 15 minutos,
  pausa longa a cada 4 focos).
- **Durações configuráveis** - foco (1-180 min), pausa curta (1-60 min),
  pausa longa (1-90 min) e ciclos (1-12), guardadas em `localStorage`.
- **Controlos** - iniciar, pausar, continuar, saltar fase e reiniciar.
  Saltar uma fase de foco avança o ciclo, mas **não** conta como sessão
  concluída.
- **Anel de progresso SVG** com a fase atual, o estado (a correr / em pausa /
  parado) e pontos do ciclo.
- **Registo persistido por dia** - sessões concluídas hoje, minutos de foco
  hoje, totais acumulados e gráfico de barras dos últimos 7 dias, em
  `localStorage` com a data local de cada dia.
- **Tempo restante no título do documento** - dá para acompanhar o bloco a
  partir de outro separador.
- **Som opcional no fim da fase** - sinal de dois tons gerado localmente com
  WebAudio (sem ficheiros de áudio), com interruptor para ligar/desligar.
- **Acessível** - navegação completa por teclado com foco visível, `progressbar`
  com valores ARIA, anúncios de mudança de fase via região `aria-live`,
  etiquetas em todos os controlos e respeito por `prefers-reduced-motion`.
- **Responsivo** - duas colunas em ecrãs largos, uma coluna em telemóvel.

## Decisões técnicas

- **Máquina de estados pura** (`src/lib/pomodoro.ts`) - transições de fase,
  ciclos, pausa/retoma e formatação sem qualquer dependência de React ou do
  DOM. Todas as funções recebem o instante atual como argumento, o que as
  torna determinísticas e testáveis.
- **Temporização por timestamp alvo, não por decremento** - ao iniciar, guarda
  `endsAt = agora + restante`; o tempo restante é sempre `endsAt - agora`.
  Um `setInterval` de 200 ms só serve para redesenhar e detetar o fim da
  fase. Como os browsers estrangulam timers em separadores de fundo, um
  contador decrementado derivaria minutos; com o timestamp alvo, ao voltar ao
  separador o relógio está certo (há ainda uma verificação imediata em
  `visibilitychange`).
- **Fim de fase sem encadeamento automático** - quando uma fase termina, o
  temporizador fica parado no início da seguinte e espera pelo utilizador.
  Se o separador estiver em segundo plano durante horas, só uma fase termina;
  as pausas não "passam" sozinhas nem se acumulam sessões falsas.
- **Estatísticas separadas da máquina de estados** (`src/lib/stats.ts`) -
  registos por dia com chave de data **local** (`AAAA-MM-DD`), para uma sessão
  terminada depois da meia-noite contar para o dia civil certo.
- **Persistência defensiva** (`src/lib/persistence.ts`) - parse/serialize
  puros com saneamento: JSON corrompido, valores fora dos limites ou tipos
  errados caem para valores seguros em vez de rebentar a aplicação. Falhas de
  `localStorage` (modo privado, quota) são silenciosas e a aplicação continua
  em memória.
- **TypeScript strict** - incluindo `noUncheckedIndexedAccess` e
  `exactOptionalPropertyTypes`; o build corre `tsc -b` antes do Vite.
- **`base: './'` no Vite** - o build usa caminhos relativos e funciona em
  qualquer subpasta de alojamento estático.
- **Identidade visual editorial clara** - fundo creme (`#FDFDF1` / `#FAFAF8`),
  tinta quase preta (`#191919`), laranja de assinatura (`#FF6A2A` / `#FF6B00`)
  e cinzentos quentes (`#AAA9A1`), na linha do portefólio pessoal do autor.
  Sem bibliotecas de UI nem fontes externas.

## Como correr

Pré-requisitos: Node.js 20+ e npm.

```bash
npm install
npm run dev        # servidor de desenvolvimento (Vite)
```

Outros comandos:

```bash
npm test           # testes unitários (Vitest, uma passagem)
npm run test:watch # testes em modo watch
npm run typecheck  # verificação de tipos (tsc -b)
npm run lint       # oxlint
npm run build      # build de produção para dist/ (tsc + vite build)
npm run preview    # pré-visualizar o build de produção
```

## Testes

A lógica pura tem cobertura unitária com Vitest (ambiente Node, sem DOM):

| Ficheiro | O que cobre |
| --- | --- |
| `src/lib/pomodoro.test.ts` | Normalização da configuração, iniciar/pausar/continuar com timestamp alvo, ausência de deriva em segundo plano, fim de fase sem encadeamento, ciclos e pausa longa, saltar sem contar sessão, progresso e formatação do tempo |
| `src/lib/stats.test.ts` | Chave de data local, registo e acumulação de sessões, totais, últimos 7 dias com zeros nos buracos (incluindo virada de mês/ano), saneamento de dados e formatação |
| `src/lib/persistence.test.ts` | Round-trip serialize/parse da configuração, das estatísticas e da preferência de som; JSON inválido e valores corrompidos |

```bash
npm test
```

## Estrutura

```
src/
  App.tsx               Interface e ligação ao relógio/persistência
  index.css             Identidade visual editorial clara
  main.tsx              Ponto de entrada
  lib/
    pomodoro.ts         Máquina de estados pura do temporizador
    stats.ts            Estatísticas diárias puras
    persistence.ts      localStorage: parse/serialize + leitura/escrita
    sound.ts            Sinal sonoro via WebAudio
    *.test.ts           Testes Vitest da lógica pura
```

## Limitações honestas

- **Sem notificações do sistema.** O som de fim de fase só toca com o
  separador aberto e com o áudio permitido pelo browser. Com o separador
  fechado, não há qualquer aviso - o título do documento ajuda apenas a quem
  está a olhar para a barra de separadores.
- **Dados só neste navegador.** O histórico vive em `localStorage`: limpar os
  dados do site apaga-o, e não há sincronização entre dispositivos nem
  exportação.
- **As fases não avançam sozinhas.** É uma escolha deliberada (ver decisões),
  mas significa que é preciso voltar ao separador para iniciar a pausa ou o
  bloco seguinte.
- **Durações só editáveis com o temporizador parado.** A correr ou em pausa,
  os campos ficam desativados para não invalidar a fase em curso.
- **Sem testes de interface.** A lógica está testada; os componentes React não
  têm testes automatizados (nem de acessibilidade) - foram verificados
  manualmente por teclado e leitura do HTML gerado.
- **Minutos de foco = duração configurada.** Uma sessão concluída regista a
  duração definida para o foco; pausas dentro da fase (pausar/continuar) não
  são descontadas nem somadas - o registo mede blocos concluídos, não tempo
  de relógio ao segundo.

## Licença

Projeto pessoal, sem licença definida. Todos os direitos reservados.
