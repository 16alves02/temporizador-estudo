# Temporizador de Estudo

Temporizador Pomodoro em **React + TypeScript + Vite**, em português europeu e inglês,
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
- **Controlos táteis** - botões de pressão com sombra dura que afundam ao
  clique (iniciar/pausar/continuar, saltar fase, reiniciar em texto
  sublinhado), placa de ajuste com steppers -/+ por duração e interruptor
  de balancim I/O para o som. Saltar uma fase de foco avança o ciclo, mas
  **não** conta como sessão concluída.
- **Cronómetro de secretária** - caixa preta com aro recartilhado,
  parafusos e mostrador esmaltado, como um temporizador de cozinha: o
  setor colorido é o tempo que falta, o ponteiro varre o aro e cada traço
  é um minuto real da fase atual (mudar a duração reimprime o aro, com os
  números a contar os minutos em falta). Carimbo da fase e estado fora do
  centro, janela de dígitos descaída, ciclo em traços de contagem. Cor
  decidida por fase: vermelhão no foco, azul-petróleo na pausa curta,
  verde musgo na longa, sobre a superfície verde-garrafa da secretária.
- **Caderno de sessões** - registo persistido por dia como folha pautada
  com margem e furos: sessões de hoje em traços de contagem (o quinto
  atravessa em vermelho), tabela dos últimos 7 dias com a linha de hoje
  marcada a marcador, soma da semana e total acumulado com traço duplo.
  Tudo em `localStorage` com a data local de cada dia.
- **Português e inglês** - interruptor PT/EN visível, preferência guardada em `localStorage` e suporte a `?lang=en` / `?lang=pt`; por omissão, português europeu. Fases (Focus / Short break / Long break), caderno de sessões, datas (`pt-PT` / `en-GB`), título e `lang` do documento mudam com o idioma, sem tocar na configuração nem nas estatísticas guardadas.
- **Tempo restante no título do documento** - dá para acompanhar o bloco a
  partir de outro separador.
- **Som opcional no fim da fase** - sinal de dois tons gerado localmente com
  WebAudio (sem ficheiros de áudio), com interruptor para ligar/desligar.
- **Acessível** - navegação completa por teclado com foco visível, `progressbar`
  com valores ARIA, anúncios de mudança de fase via região `aria-live`,
  etiquetas em todos os controlos e respeito por `prefers-reduced-motion`.
- **Responsivo e assimétrico** - cronómetro à esquerda, caderno descaído
  e ligeiramente rodado à direita, placa de ajuste encostada à direita
  por baixo; em telemóvel empilha cronómetro, caderno e placa, sem
  transbordo horizontal.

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
- **Identidade visual de objeto físico** - sem gradientes, vidro, brilho,
  cartões iguais, pílulas ou serifadas decorativas: superfícies opacas e
  sombras duras deslocadas. Secretária verde-garrafa (`#1A2921`), caixa
  preta e mostrador esmaltado (`#ECEEE8`), caderno em papel pautado com
  margem vermelha e placa metálica escura. Uma cor saturada por fase
  (vermelhão `#BE3517`, azul-petróleo `#0F6E7E`, verde musgo `#31572C`),
  números tabulares em mono do sistema e microcopy pt-PT ligada aos
  minutos reais de cada fase. Sem bibliotecas de UI nem fontes externas.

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
  index.css             Cronómetro de secretária, caderno e placa de ajuste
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
