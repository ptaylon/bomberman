# Estopim (protótipo)

Jogo de aventura online, visto de cima, num mundo aberto: você solta bombas, abre baús, junta moedas,
pega equipamentos que dão habilidades novas e dirige um carro. Este é o primeiro protótipo jogável,
feito para responder uma pergunta: **bombas num mundo aberto com veículos são divertidas jogando online?**

"Estopim" é um nome provisório. Toda a arte é desenhada em código e é própria do jogo.

## O que já tem

- Uma zona de mundo aberto (80 x 56 blocos) com estradas, lago com ilha, rio com ponte, duas ruínas, praça e uma clareira escondida.
- Até 8 jogadores por sala, com bots completando a sala.
- Bomba com pavio de 2,5 s e explosão em cruz, que quebra caixas e abre baús.
- 4 power-ups: mais alcance, mais bombas, mais velocidade e chutar bomba.
- 5 equipamentos, em 2 espaços (Q e E), que saem dos baús roxos:
  - **Luva:** arremessa a bomba por cima das paredes.
  - **Gancho:** puxa você até a parede, pedra ou caixa à frente, por cima da água. É o jeito de chegar à ilha do lago.
  - **Detonador:** suas bombas só explodem quando você mandar.
  - **Tijolo:** levanta uma caixa no bloco à sua frente, para fechar caminho (ela não dá prêmio ao quebrar).
  - **Rede:** joga uma rede em linha reta que prende o primeiro rival por 1,6 s.
- 3 itens de efeito, que saem das caixas e baús:
  - **Casca de coco:** aguenta uma explosão.
  - **Pimenta:** corre muito mais por 7 s.
  - **Drone Colibri:** um beija-flor mecânico que busca as moedas a até 3 blocos de você, por 30 s.
- 3 bichos para montar, que às vezes aparecem ao quebrar caixas e abrir baús. Cada um aguenta uma explosão
  (você cai do bicho e fica protegido por um instante) e tem uma habilidade no botão do carro (F ou Y):
  - **Tatu Rolão:** rola 6 blocos para a frente e empurra a bomba que estiver no caminho.
  - **Dona Capi (capivara):** nada na água, então chega à ilha do lago e atravessa o rio. É um pouco mais lenta.
  - **Tucano Bicudo:** dá um grito que deixa tonto quem estiver a até 3,5 blocos.
  Montado não dá para entrar no carro. Pegar outro bicho troca e deixa o antigo no chão.
- Um carro para 2 pessoas: quem dirige anda rápido, o passageiro solta bombas pela janela, e o carro explode se tomar uma bomba.
- Modo caça ao tesouro de 5 minutos, com placar no fim e volta ao lobby.
- Quem é derrubado volta num ponto de retorno e deixa metade das moedas e um power-up no chão.
- Menu inicial: Jogar online, Jogar com bots, Personagem e Controles. Funciona com mouse ou toque, teclado (setas, Enter, Esc) e controle (direcional, A escolhe, B volta).
- Seleção de personagem: 8 personagens prontos e ajuste de nome, cor do corpo, cor da roupa, chapéu ou acessório e rosto, salvo no navegador.
- Tela de controles: troca a tecla (até duas por ação) e o botão do controle de cada ação, salvo no navegador.
- Lobby: quem está na sala, o personagem de cada um e quem está pronto. Com todos prontos, a partida começa em 3 segundos;
  o anfitrião (quem entrou primeiro) escolhe os bots e pode começar sem esperar. Quem entra no meio vai direto para a partida.
- Durante a partida, Esc ou Start abre um menu para continuar ou sair (jogando só com bots, o tempo para).

## Controles

Estes são os padrões. Tudo menos Esc, M, Start e o direcional pode ser trocado na tela **Controles**.

| Tecla | Ação |
| --- | --- |
| Setas ou WASD | Andar |
| Espaço | Soltar bomba (no carro: passageiro solta bomba, motorista buzina) |
| Q / E | Usar o equipamento do espaço 1 / 2 |
| F | Entrar e sair do carro; montado, usa a habilidade do bicho |
| M | Ligar e desligar o som |
| Esc | Menu da partida |

**Controle (Xbox, PlayStation e outros no layout padrão), pela Gamepad API do navegador:**

| Botão | Ação |
| --- | --- |
| Analógico esquerdo ou direcional | Andar |
| A (Cruz no PlayStation) | Soltar bomba |
| X ou LB / B ou RB | Usar o equipamento do espaço 1 / 2 |
| Y (Triângulo) | Entrar e sair do carro; montado, usa a habilidade do bicho |
| Start | Menu da partida |
| Nos menus: direcional, A e B | Navegar, escolher e voltar |

O controle vibra com explosões perto e quando você é derrubado, se o navegador permitir.
Teclado e controle funcionam ao mesmo tempo. Conecte o controle por cabo ou Bluetooth e aperte qualquer botão para o navegador reconhecer.

## Stack

- **TypeScript** de ponta a ponta, num monorepo com npm workspaces.
- **Phaser 4.3** no navegador (WebGL), com **Vite** para desenvolvimento e build.
- **Colyseus 0.18** no servidor (Node 22), com o servidor mandando em tudo.
- As regras do jogo ficam em `packages/shared` e rodam iguais no servidor e no navegador.

```
packages/shared   regras do jogo: mapa, movimento, bombas, carro, equipamentos, bots
apps/server       servidor Colyseus + Express (serve o jogo e o WebSocket na mesma porta)
apps/client       jogo no navegador (Phaser 4), tela de criação de personagem
```

## Rodar no seu computador

Precisa de Node 22 ou mais novo.

```bash
npm install
npm run dev
```

Isso sobe o servidor em `http://localhost:2567` e o jogo em `http://localhost:5173`.
Abra o jogo em duas abas e clique em **Jogar online** nas duas: as duas entram no mesmo lobby.
Marque **Estou pronto** nas duas (ou clique em **Começar agora** na aba do anfitrião).
O botão **Jogar com bots** roda tudo dentro do navegador, sem servidor.

Para jogar com amigos na mesma rede, rode o servidor e o cliente em terminais separados, com o cliente aberto para a rede:

```bash
npm run dev:server
npm run dev:client:lan
```

O terminal do cliente mostra um endereço `Network` (algo como `http://192.168.0.10:5173`). Abra o jogo por esse endereço e mande
para os amigos; o campo **Servidor** da tela inicial já aponta para o mesmo computador.

Outros comandos:

```bash
npm test               # rodada de 5 minutos só com bots, regras do lobby e da troca de controles
npm run typecheck      # confere os tipos dos três pacotes
npm run build          # gera o jogo em apps/client/dist (o servidor passa a servir ele)
npm start              # sobe só o servidor, servindo o jogo gerado
npm run build:offline  # gera a versão de teste que roda só no navegador, com bots
```

Variáveis do servidor: `PORT` (padrão 2567), `BOTS` (quantos bots completam a sala, padrão 3, 0 desliga),
`MAP_SEED` (semente do mapa).

## Publicar

O projeto sobe como **um container só** (veja o `Dockerfile`), que serve o jogo e o multiplayer na mesma porta.

- **Para testar entre nós:** Railway, Render ou qualquer serviço que rode Docker e aceite WebSocket.
  Aponte para este repositório e use a porta da variável `PORT`.
- **Para jogadores no Brasil:** uma máquina pequena no Amazon Lightsail em São Paulo, com o mesmo container:

```bash
docker build -t estopim .
docker run -d -p 80:2567 --restart unless-stopped estopim
```

Depois é só abrir o endereço da máquina no navegador e clicar em **Jogar online**.

## Como o online funciona

- O navegador manda só comandos (direção, bomba, equipamento, carro), 20 vezes por segundo, cada um numerado.
- O servidor roda a simulação a 20 passos por segundo e manda o estado para todos.
- O próprio boneco anda na hora na sua tela (previsão no cliente) e é corrigido de leve quando o servidor responde.
- Os outros jogadores, o carro e as bombas aparecem 100 ms no passado, com interpolação, para o movimento ficar suave.
- Bombas, explosões e pontos são decididos só pelo servidor.

## Diferenças em relação ao plano e próximos passos

- O mapa é gerado por código a partir de uma semente. Trocar para mapas feitos no **Tiled** é um próximo passo.
- O estado vai por mensagens JSON (cerca de 3 KB por passo com 8 jogadores). Passar para a sincronia por diferenças do
  Colyseus (Schema) vem quando o mapa crescer.
- O plano citava Colyseus 0.17. Usei a 0.18, que é a atual, com a versão fixada no `package.json`.
- Controles na tela do celular ainda não existem (controle físico já funciona).
- Próximas conversas: quais equipamentos entram, se ficam ao ser derrubado, combinação de itens e progressão entre partidas.
