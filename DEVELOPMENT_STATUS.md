# Development Status

## v33 mínima — luminárias somem no cutaway (local, NÃO publicada)
Build `VS06-v33-20270102`. Só o feedback do Sidney ("as luminárias
estão atrapalhando no galpão"): os corpos das 25 luminárias penduradas
saíram do estático geral e vivem no grupo do teto — dentro do
galpão/cutaway ativo terminam ocultos (visible=false) com a mesma
histerese/interpolação do teto, sem piscar; fora, apresentação intacta.
As 2 PointLights internas do World são separadas dos corpos e seguem
acesas dentro (intensidade 55). Draw calls sem piora (haste/cúpula no
rDark do grupo, discos num mesh como antes; cena estimada inalterada
142 meshes/111.096 tri). 144 testes verdes (1 novo v33: visibilidade
dentro/fora/soleira, luzes preservadas, draw calls dentro < fora).
Relatório: `~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v33.md`.
NÃO é aprovação visual no iPhone; publicação só com permissão do Sidney.

## v32 corretiva — clip na parede + banner demo sobre painel (local, NÃO publicada)
Build `VS06-v32-20270102`. Só os 2 itens do playtest da v31. P0 causa
raiz: corpo visual do rig premium (0,67 frente/0,62 lados) maior que
PLAYER_RADIUS 0,56 + pilastras/rodapé/faixa sobressaindo até 0,155 além
do collider do painel = clip de até ~0,27 na parede oeste. Correção sem
mudar PLAYER_RADIUS: colliders de parede (galpão/escritório/cerca)
cobrem a extensão visual completa + WALL_CLEARANCE 0,12
(PLAYER_VISUAL_RADIUS 0,68); guias/batentes/folha das portas ganham
collider. P1: #demo-banner z-index 44→19 (camada HUD, abaixo do painel
20), título legível em retrato/paisagem, banner visível na demo.
143 testes verdes (2 novos v32: 21 aproximações frontal/lateral/diagonal
a todas as paredes com distância ≥0,68 da geometria visual em todo
frame + ordenação z-index). Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v32.md`.
NÃO é aprovação visual no iPhone; publicação só com permissão do Sidney.

## v31 — galpão completo + cutaway + personagens premium + qualidade adaptativa + demo (local, NÃO publicada)
Build `VS06-v31-20270102`. Feedback do Sidney na v30 (validada no
iPhone): bonecos com poucos detalhes/pouca resolução e máquinas
deveriam ficar dentro do galpão; pedido extra: save completo de
vitrine. Pacotes: (A) galpão jogável único x[-22,14]×z[-13,15.5]
com escritório/recebimento/16 baias/expedição/manutenção dentro,
pátio sul só entrada/estacionamento, piso zonado, corredores reais
(grade alargada 3,9×3,9), spawn na entrada, A* de todos os agentes
no novo layout; (B) cutaway com histerese (dentro: teto oculto +
parede sul translúcida; fora: fachada inteira), portas de enrolar
abertas reais, colisão = visual da mesma fonte (HALL/HALL_DOORS);
(C) personagens premium geometria+texturas canvas (rosto/kimono
floral/óculos com lentes/cabelo/mãos/botas; Ravena musculosa;
funcionários com crachá/capacete/props), animações preservadas;
(D) qualidade adaptativa pixelRatio 2→1.5→1.25→1.0 com histerese
(janelas de 2s, cooldown 8s, meta 60/piso 30), reduz efeitos/sombras
antes de geometria, nível no debug; (E) modo demo seguro
`?demo=completo` ou Configurações → "Ver fábrica completa (demo)":
vitrine completa em memória (16 estações, equipe completa, P&D máx,
reputação/campanha/contrato, estoques cheios), banner com sair, e
NENHUMA escrita por cima do save real (teste byte a byte). Sem
sistema novo/economia/schema (v10). 141 testes verdes (9 novos v31);
cena 142 meshes/111,1k tri/26 casters (guardrail <150/<150k).
Relatório: `~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v31.md`.
NÃO é aprovação visual no iPhone; publicação agrupada depois.

## v30 corretiva — operador logístico drenando (local, NÃO publicada)
Build `VS06-v30-20270102`. Causa raiz: sem histerese, cada mergulho de
1 unidade abaixo do mínimo abria rodada nova com orçamento cheio —
operador comprava lote atrás de lote (estoque ~295 com mínimo 200).
Correção: após atingir o mínimo, nova rodada só abaixo de
(mínimo − lote); acima do mínimo nunca compra; orçamento esgotado
aguarda mudança de config. Deslocamento: rota A* (mesma dos
manutentores, raio +0,15, vários waypoints/tick) posto↔depósito/
expedição — o desvio perpendicular travava o operador em oscilação
(harness: >3 min parado sem chegar). Ponto de trabalho z+2,6.
132 testes verdes (3 novos v30: cenário ao vivo 5 min, histerese,
orçamento aguardando); cena dentro do guardrail. Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v30.md`.
NÃO é aprovação visual no iPhone; publicação depois.

## v29 corretiva — equipe invisível (local, NÃO publicada)
Build `VS06-v29-20270102`. Causa raiz provada por harness com THREE
real + save do playtest + câmera retrato: os 3 rigs existiam íntegros,
mas os postos sudoeste (-14,6..-10,8, z=10,6) ficavam fora do quadro
do spawn/estações/expedição (NDC x -3 a -6). Postos movidos para o
apron central norte (manutentores z=-1,6 centro→fora; operador/
expedidor ±6,6/-0,2): 3/3 no quadro já do spawn. Idle vivo no posto.
Poste leste "inclinado" era carro estacionado em cima dele (23,4,20
sobre o poste 24,19): CAR_SPOTS/POLE_SPOTS fonte única, carros longe.
129 testes verdes (novo: projeção de câmera + caminho do operador +
poste×carro); cena 134 meshes/55,7k tri. Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v29.md`.
NÃO é aprovação visual no iPhone; publicação agrupada depois.

## v28 corretiva — playtest v27 (local, NÃO publicada)
Build `VS06-v28-20270102`. Fernanda na praça aberta ao sul do
escritório (raio 5,4, balão+botão na mesma condição, clique nela
abre Missões, escritório aberto na frente). Equipe unificada
(TeamVisuals: conta do painel = rigs no mundo, postos abertos com
anel colorido). Linha fixa decorativa (4 caixas iguais) removida;
estações sem casca igual, lâmpada grande + peça móvel em todas,
faminta vermelha/congelada. Depósito/expedição por distância à
borda (4 lados). Marcador de objetivo com clamp que nunca fica sob
reset/joystick; postes verticais reforçados. Zoom landscape mantido.
Sem sistema novo/economia/schema. 128 testes verdes (incl. DOM com
save do playtest R$8.565/pedido 125/componentes 0/equipe 3); cena
134 meshes/55,7k tri. Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v28.md`.
NÃO é aprovação visual no iPhone; publicação agrupada depois.

## v27 corretiva — playtest da v26 (local, NÃO publicada)
Build `VS06-v27-20270102`. Fernanda invisível era ocultação (atrás da
mesa, sob o telhado; rig provado correto com Three real): agora em pé
na frente da mesa, fora do telhado, com collider próprio; paletes só
no extremo oeste (PALLET_SPOTS). Funcionários: postos no pátio aberto,
rig nasce no posto, frustumCulled=false nos rigs de equipe/Fernanda,
sync garante N contratados = N rigs. PLAYER_RADIUS 0,45→0,56 (corpo
visual) sem clipping na parede. Estações com silhueta física própria
(braço montador, prensa, bancada eletrônica, anel de medição,
prateleira), lâmpada esférica maior em todas, peça móvel por tipo
congelando faminta. P2: marcador de objetivo na faixa central, postes
retos/menores com base, raio depósito/expedição 4,4 (comprar dos 4
lados). Sem sistema novo/economia/schema. 122 testes verdes; cena
133 meshes/56,1k tri. Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v27.md`.
NÃO é aprovação visual no iPhone.

## v26 corretiva — playtest real da v25 (local, NÃO publicada)
Build `VS06-v26-20270102`. Causa raiz principal: `mergeByMaterial`
assava a matriz MUNDIAL das peças e recolocava o resultado sob o grupo
— grupo fora da origem = transformação duplicada (cabeça/pernas da
Ravena soltas, braços/props de funcionários flutuando, escritório da
Fernanda e plataformas de depósito/expedição deslocados). Merge agora
assa relativo à raiz. Além disso: Ravena reconstruída em escala de
cachorro com offset lateral e descanso na caminha do escritório;
galpão recuado p/ norte (frente z=-4) para a 1ª fileira de baias não
nascer dentro da caixa sólida do prédio; cerca perimetral fechada nos
4 lados com visual = colisão (FENCE); estações com silhueta por tipo,
entrada/saída e peça móvel animada; funcionários com pernas
articuladas e postos fora de colliders; UI sem texto vazando/cortando;
banner de atualização lembrado na sessão. Sem sistema novo, sem mudar
economia/preços/schema. 118 testes verdes; cena estimada 130
meshes/48,8k tri (16 estações + equipe completa). Relatório:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v26.md`.
Correção técnica — NÃO é aprovação visual no iPhone.

## Consolidação v18–v25 — revisão integrada concluída, pacote pronto
Build segue `VS06-v25-20270102` (nenhum bug de código encontrado na
revisão integrada; só testes novos, sem mudança de gameplay).
- 113 testes verdes (`node tests/run-tests.mjs`), incluindo 2 novos de
  consolidação: migração encadeada v3→v10 com save sintético de cada
  versão (preservação + idempotência + sem NaN) e jornada econômica
  ponta a ponta de 90 min simulados (novo jogo → 1ª entrega →
  automação → operador/expedidor → contrato → P&D → reputação, com
  reload no meio e invariantes a cada segundo: 129 pedidos, saldo
  R$ 297.776, reputação 123).
- `node --check` limpo em src/tests, imports locais todos resolvidos,
  servidor local 200 em index/módulos/CSS/SW/manifest com chip v25.
- Cena estimada 111 meshes/38,1k tri (16 estações + equipe completa),
  dentro do guardrail (<150 draw calls/<150k tri) — estimativa por
  código, não FPS real.
- ZIP completo (sem .git):
  `~/workspace/your_files/fernanda-care-v25-pacote-completo.zip`.
  Relatório consolidado v18–v25:
  `~/workspace/your_files/fernanda-care-relatorio-consolidado-v18-v25.md`.
- Próximo passo único: publicação agrupada v17→v25 com permissão
  manual do Sidney no GitHub (registrar SHA junto ao BUILD_ID,
  conferir chip/`?debug=perf` no ar) e validação no iPhone dele —
  nenhuma fase está visualmente aprovada sem o aparelho.

## VS11 v25 — Marketing/reputação + primeira sessão — local, aguardando publicação agrupada
Build `VS06-v25-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v24; NÃO publicado (publicação agrupada
com permissão manual do Sidney). Relatório completo:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v25.md`.

VS11 (consenso Muse × ChatGPT):
- Reputação 0–1000, progressão própria: pedido +2, contrato no prazo
  +8/+12/+16 (curto/padrão/grande), expirado −15, cancelado −5.
  Níveis Iniciante/Conhecida/Respeitada/Referência/Premium com bônus
  só em contratos (+0/5/10/15/20%). Pedido normal e excedente sem
  bônus de reputação/campanha (não duplica com Qualidade do P&D).
- Campanhas (custo antecipado, duração em gameTime, 1 ativa por vez,
  não acumuláveis): local R$ 5k/+10%/20 min, regional R$ 15k/+20%/
  30 min (exige 100 pontos), nacional R$ 40k/+30%/45 min (exige 300).
  Valores recalibrados por simulação — os de exemplo do consenso
  (10k/40k/120k por 10 min) nunca se pagavam; os atuais exigem fluxo
  sustentado de contratos, e o painel mostra o break-even.
- Bônus trava na aceitação do contrato (reputação ≤20% + campanha
  ≤30%, teto combinado +50%; taxa/penalidade sobre o total). Campanha
  depois não retroage; fim da campanha não tira bônus travado;
  ofertas exibem a projeção completa. Fim da campanha processado uma
  vez em gameTime (offline não consome).
- Schema v10 (reputation, campaign, reputationStats,
  tutorialWelcomeSeen); migração v9→v10 infere reputação dos fatos
  sem dinheiro novo nem bônus retroativo, veterano sem tutorial.
- Primeira sessão: tela inicial (Continuar/Novo jogo com o reset
  confirmado existente, créditos Fernanda/Sidney/Ravena) só em save
  novo ou via Configurações, mundo pausado atrás dela; boas-vindas da
  Fernanda uma única vez; indicador discreto de objetivo (setinha +
  distância, some sem urgência/missão com lugar).
- Simulações 30 min/2 h: produção idêntica em todos os cenários
  (bônus redireciona margem, não cria unidades); local/regional se
  pagam com contratos contínuos, nacional é marginal (precisa de
  quase toda a duração); sem contratos, campanha é custo puro exato
  (−R$ 5 mil); combinado máximo 1,30× o lucro/h da base em 30 min e
  1,12× em 2 h. Cena idêntica à v24 (111 meshes/38,1k tri).

Testes: `node tests/run-tests.mjs` (111 testes: 99 da v24 + 12 novos
VS11). Validação visual/gameplay/FPS no iPhone pendente; simulação e
estimativa de cena não substituem o aparelho.

## VS10 v24 — P&D + expansão — local, aguardando publicação agrupada
Build `VS06-v24-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v23; NÃO publicado (publicação agrupada
com permissão manual do Sidney). Relatório completo:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v24.md`.

VS10 (consenso Muse × ChatGPT):
- P&D 3 trilhas × 3 níveis (25k/75k/200k por nível, total 900k),
  compra atômica sem saldo negativo, efeito imediato/persistido:
  Eficiência +10% sobre a taxa-base por nível (aditivo, ×1,30 no
  nível 3), consumo e offline proporcionais; Logística +1.000 de
  capacidade e lote 100→200→300→500 por nível (sem componentes
  grátis; operador respeita lote/capacidade/orçamento); Qualidade
  +R$ 2/un só no pedido normal por nível (teto +R$ 6) — contratos e
  excedente sem bônus (anti duplicação, testado).
- Expansão: limite explícito de 8 baias (4×2); 1ª expansão +4 baias
  (fileira sul) por R$ 150k, 2ª +4 (total 16) por R$ 400k. Baias
  marcadas no chão antes/depois (teal livre, âmbar bloqueada), piso
  estendido, pallets/cones realocados. Sem baia livre, construir
  bloqueia com mensagem clara sem cobrar. Schema v9 (research,
  expansion, researchStats); migração v8→v9 idempotente com expansão
  inferida das estações existentes.
- Achado corrigido: grade cheia tornava estações internas
  inalcançáveis para reparo e travava o manutentor. Collider da
  estação virou o corpo (corredor de 1,15 entre fileiras) e o
  manutentor roteia com A* até o ponto de reparo.
- UI: sub-abas Produção/P&D/Expansão na Fábrica (menu segue com 6
  botões); Construir mostra baias usadas/limite e taxa efetiva.
- Cena: estações instanciadas/fundidas globalmente (roletes/
  produtos/lâmpadas/alertas = 4 InstancedMesh no total); estimativa
  com equipe completa: 16 estações = 111 meshes/38,1k tri, dentro do
  guardrail (<150/<150k) em qualquer expansão.
- Simulações 30 min/2 h (fábrica madura 480 un/min): payback
  qualidade 1 = 26 min, eficiência 1 = 59–64 min, trilhas completas
  104–241 min, tudo no máximo 179–183 min; logística sem retorno
  direto (compras 572→115 em 2 h). Nenhum payback < 15 min → custos
  do consenso mantidos. Qualidade não é máquina de dinheiro (mesmas
  unidades, lucro/h 1,67× no nível 3). Expansão com estações novas:
  payback 35 min (1ª) / 54 min (2ª).

Testes: `node tests/run-tests.mjs` (99 testes: 87 da v23 + 12 novos
VS10). Validação visual/gameplay/FPS no iPhone pendente; simulação e
estimativa de cena não substituem o aparelho.

## VS09 v23 — Contratos + automação humana — local, aguardando publicação agrupada
Build `VS06-v23-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v22; NÃO publicado (publicação agrupada
com permissão manual do Sidney). Relatório completo:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v23.md`.

VS09 (consenso Muse × ChatGPT):
- Contratos: quadro com 3 ofertas determinísticas por ciclo (curto
  150–250 un/5–7 min/R$ 20–22, padrão 250–400/8–11/R$ 18–20, grande
  400–600/12–15/R$ 16–18, produto nomeado), taxa de preparação 5% ao
  aceitar, penalidade 15% ao expirar limitada ao saldo, cancelar
  perde só a taxa, 1 ativo por vez, sem renovação automática.
  Prazo em tempo de jogo acumulado persistido (gameTime): fechar o
  app não pune ausência; expirar processado uma vez, inclusive ao
  reabrir. Reserva explícita de finished: pedido e contrato reservam
  suas quantidades, excedente só acima das duas reservas, prioridade
  do jogador (toggle persistido) decide quem consome primeiro.
  Entrega na expedição com botão próprio, atômica, anti clique duplo.
- Operador logístico (R$ 15/min, visível no depósito): compra lotes
  de 100 quando components < mínimo definido pelo jogador,
  respeitando capacidade/dinheiro/orçamento máximo por rodada
  (config persistida no painel Equipe); orçamento esgotado antes do
  mínimo = aguarda até mudar config/repor manual, nunca gasta além
  do orçamento; sem dinheiro/espaço aguarda com toast throttled.
- Expedidor (R$ 15/min, visível na expedição): uma ação a cada 4 s —
  pedido normal, depois contrato (ou contrato primeiro se
  priorizado; contrato com reserva completa não fica atrás de
  pedidos seguintes), depois excedente em lote ≥200 acima das
  reservas. Sem duplicar, respeita reservas.
- Salários unificados (manutentores+operador+expedidor) inclusive
  esperando, sem salário offline, sem saldo equipe aguarda sem
  negativar. Schema v8 (gameTime, contracts, staff, automationConfig,
  automationStats); migração v7→v8 segura/idempotente, saneamento
  recalcula reward/fee/penalty.
- Cena: rigs de funcionário fundidos (3 meshes), produtos das
  estações em InstancedMesh, merges vertex-color Ravena/Sidney;
  estimativa com equipe completa (6 manutentores+operador+expedidor)
  e 5 estações = 145 meshes/34,2k tri, dentro do guardrail.
- Simulações 30 min/2 h (fábrica madura 480 un/min): manual atento
  segue levemente à frente; automatizadas sem funcionários colapsam
  com jogador ausente (89 min faminto/2 h); equipe completa sustenta
  sem o jogador (salários R$ 10.080/2 h); equipe+contratos lucra
  +37%/h redirecionando margem (119 contratos/2 h, 0 expirados;
  cenário sabotado expira 1 com penalidade). Sem ajuste de
  salários/taxas: teto é produção/componentes.

Testes: `node tests/run-tests.mjs` (87 testes: 71 da v22 + 16 novos
VS09). Validação visual/gameplay/FPS no iPhone pendente; simulação e
estimativa de cena não substituem o aparelho.

## VS08 v22 — Manutenção + manutentores — local, aguardando publicação agrupada
Build `VS06-v22-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v21; NÃO publicado (publicação agrupada
com permissão manual do Sidney). Relatório completo:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v22.md`.

VS08 (consenso Muse × ChatGPT):
- Condição por estação 0–100, desgaste 1 ponto/1,5 min produzindo
  (parada/faminta/falhada não desgasta; grace até a 1ª entrega).
  Aviso aos 40 (lâmpada âmbar + toast, sem parar); falha aos 20
  (para, lâmpada vermelha piscando + sinal de alerta sobre a estação,
  barra de condição no painel Fábrica, objetivo contextual).
- Falha determinística por especialidade (base por tipo de estação +
  contador, gira mecânica→elétrica→programação). Reparo manual do
  Sidney perto da estação: segurar 15 s (cancelável ao soltar/sair do
  raio, sem cobrar), +35, peças 5% do custo cobradas atomicamente na
  conclusão (sem saldo = não repara, nunca negativo). Preventiva
  permitida em aviso (≤40).
- Painel Equipe: mecânico R$ 12/min, eletricista R$ 18/min,
  programador R$ 24/min, máx. 2/especialidade, contratar/demitir sem
  taxa/multa. Salário por segundo de jogo; sem saldo, equipe aguarda
  sem trabalhar (saldo nunca negativo) e retoma ao entrar dinheiro.
  Manutentor visível (rig com cor da especialidade + caixa de
  ferramentas) caminha com colisão/desvio até a estação falhada da
  sua especialidade, repara em 10 s (+50, mesmas peças).
- Save schema v7 (condition/faultType/faultCount, maintainers,
  salaryAcc, maintenanceStats); migração v6→v7 segura/idempotente,
  autosave/backup/reset preservados. Offline: desgaste proporcional
  às unidades, produção limitada pelo tempo até falhar (nunca abaixo
  de 20, sem duplicar); salário não corre offline.
- Simulações 30 min/2 h (fábrica madura desgastada): abandono para
  292,5 min-estação em 2 h; manual atento e equipe completa reduzem
  para ~1,5 min-estação; equipe custa R$ 6.480 de salários em 2 h e
  ainda termina ~R$ 171 mil à frente do abandono (manual atento sai
  mais barato que equipe — equipe é conveniência/automação).

Testes: `node tests/run-tests.mjs` (71 testes: 57 da v21 + 14 novos
VS08). Validação visual/gameplay/FPS no iPhone pendente; simulação e
estimativa de cena não substituem o aparelho.

## VS07 v21 — Visual + som — local, aguardando publicação agrupada
Build `VS06-v21-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v20; NÃO publicado (publicação agrupada
com permissão manual do Sidney). Relatório completo:
`~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v21.md`.

VS07 (consenso Muse × ChatGPT), sem misturar manutenção/contratos/
economia — save/economia/colisão/reset/debug preservados (arquivos de
gameplay/save/colisão intocados):
- Visual em camadas com medição por estimativa de código
  (`tests/scene-estimate.mjs`, THREE falso contando meshes/geometrias;
  sem browser headless, não é FPS real): merge de geometria estática
  por material derrubou a cena de 579 para 149 meshes estimados no
  pior caso (5 estações), 27,8k triângulos — dentro dos guardrails
  provisórios (<150 draw calls, <150k tri). Passe de sombra: +26
  casters seletivos no pior caso.
- Céu em gradiente + nuvens fundidas derivando, névoa leve, paleta
  cartoon premium harmonizada (flatShading), iluminação hemisférica +
  1 direcional com sombras 1024 (casters só personagens/estações),
  pixelRatio mantido em 1.5.
- Piso industrial com grade/faixas de segurança/baias (textura canvas,
  1 draw call), grama fora, placa "FERNANDA CARE" no galpão.
- Sidney com rosto/capacete/colete e andar real (braços/pernas em
  oposição + bob); Fernanda refinada (idle/aceno mantidos); Ravena com
  orelhas/focinho/coleira, cauda abanando e trote. Contorno sutil
  (casca invertida) só tronco/cabeça dos personagens e corpo das
  estações.
- UI redesign: cartões arredondados, ícones SVG inline desenhados
  (sem emoji-ícone), botões de polegar ≥48px, retrato/paisagem sem
  cobrir texto, chip de build/objetivo contextual/balão preservados.
- Feedback: partículas ao construir/comprar/entregar/vender, "+R$"
  flutuante na expedição, pulso da estação produzindo (faminto
  vermelho sem pulso, regra C2 intacta).
- Som WebAudio sintetizado de escopo limitado: clique UI, construir/
  comprar, confirmação de entrega, negado discreto. Sem hum/passos/
  música. Mudo global persistido (chave própria, fora do save) com
  botão visível + toggle em Configurações; AudioContext só após gesto.

Testes: `node tests/run-tests.mjs` (57 testes: 50 da v20 + 7 novos de
som/mudo, ícones sem emoji, cena estimada no guardrail, merge,
animação, partículas, qualidade). Validação visual/FPS no iPhone
pendente; estimativa de código não substitui o aparelho.

## VS06 v20 — Rebalanceamento + Fernanda/missões (C3) — local, aguardando publicação agrupada
Build `VS06-v20-20270102` (chip/cache/`?v=` derivam do BUILD_ID).
Implementado localmente sobre v19 (B+C1+C2); NÃO publicado (publicação
agrupada v18+v19+v20 depois, com permissão manual do Sidney).
Relatório completo: `~/workspace/goals/jogo-fernanda-care/hidden_files/relatorio-v20.md`.

C3 (consenso Muse × ChatGPT):
- Rebalanceamento: taxas /2 (starter 90, molding 150, pcb 240,
  calibration 360 un/min); componente R$ 3/un (lote 100 = R$ 300);
  pedido 100 un, +25/entrega, teto 400; recompensa R$ 12/un; excedente
  R$ 7/un acima do reservado ao pedido ATUAL (dinâmico); offline 50%/2h
  só automatizadas. Automatizar = 40% do custo da estação (custo de
  upgrade, não eficiência). Custos superiores ajustados por simulação
  (molding 14.000, pcb 30.000, calibration 75.000, armazém 24.000):
  com os custos da v19 a fábrica toda era comprada em ~18 min; agora
  molding ~10,8 min, pcb ~25,3 min, calibration ~42,8 min (política
  otimista sem deslocamento). 1ª entrega aos 67s de produção.
- Fernanda no escritório (oeste): rig próprio (cabelo castanho ondulado
  com mechas loiras, óculos, kimono floral, top vermelho, calça cargo
  bege), idle animado, vira/acena na proximidade, balão de fala sem
  cobrir o HUD, botão contextual "Falar com a Fernanda" → painel de
  missões. Colliders de mesa/paredes do escritório.
- 8 missões sequenciais guia (sem travar gameplay): construir, comprar
  componentes, produzir 50, primeira entrega, automatizar, segunda
  estação, vender excedente (só aparece quando há excedente; não trava
  a meta de saldo), meta de saldo R$ 15.000. Recompensas idempotentes
  total R$ 770 de valor (≤10% da molding); concessão+marcação+
  persistência na mesma transação. Schema v6 (missionIndex +
  missionsDone + contadores de compra/venda); migração v5→v6 marca
  pelos fatos sem recompensa retroativa.
- Produtos nomeados alternando por pedido ("Kit de biofeedback
  muscular" / "Kit de eletrodos para estimulação") no HUD, objetivo,
  expedição, painel Fábrica, balão e missões.

Testes: `node tests/run-tests.mjs` (50 testes), incluindo economia nova,
missões (única/reload/excedente/ignorar/migração), Fernanda/colisão do
escritório e simulações 10/30/120 min (starter isolada, starter+2ª,
progressão livre, automatizadas+offline). Validação no iPhone pendente;
não é validação visual/gameplay no aparelho.

## VS06 v19 — Loop de estoque (C2) — local, aguardando publicação agrupada
Build `VS06-v19-20270102` (chip/cache/`?v=` derivam do BUILD_ID como na v18).
Implementado localmente sobre B+C1; NÃO publicado (publicação agrupada
depois, com permissão manual do Sidney).

C2 (consenso Muse × ChatGPT):
- Schema v5: `components` + `finished`. Jogo novo: 50 componentes.
  Migração v4→v5 uma única vez: 100 componentes de cortesia e
  `finished = clamp(produced - ordersDelivered*100, 0, 1000)` (excedente
  real preservado, pode passar de 100). Dinheiro/estações/pedidos
  preservados; estoques saneados (inteiros, ≥0, ≤ capacidade).
- Loop: estações consomem 1 componente/unidade e produzem acabados;
  sem componentes param (lâmpada vermelha, esteira congelada, estado
  faminto no HUD/painel) e retomam ao repor. Fim da receita passiva:
  dinheiro só em entrega de pedido e venda de excedente.
- Depósito (oeste) e expedição (leste) como pontos físicos com placa e
  pilha de caixas proporcional ao estoque (teto visual) + colliders.
  Botão contextual só perto do ponto: comprar lote de 100 componentes
  por R$ 100 (repetível, respeita dinheiro/capacidade 1000); na
  expedição, Entregar pedido (consome exatamente 100, +R$ 1.500,
  atômico, guarda anti clique duplo) e Vender excedente (só acima dos
  100 reservados, R$ 8/un). Armazém: +1.000 de capacidade de
  componentes, sem bônus de preço.
- Automação/offline: "Automatizar" por estação no painel Fábrica
  (40% do custo, flag salva). Offline só estações automatizadas:
  `min(components, taxaAutomatizada/min × minutos × 0.5)`, teto 2h,
  unidades inteiras, sem gerar dinheiro/componentes, relógio para
  trás = 0, processado uma vez via `lastSavedAt` e persistido antes
  do toast resumo. Sem automatizada = zero offline.
- HUD: chips de componentes/acabados, objetivo contextual
  (construir → repor → produzir → entregar); painel Fábrica com
  estoques, consumo/min, estado faminto e botão automatizar.
- Preservados: autosave/backup (B), colisão (C1), reset, carimbo,
  `?debug=perf` (agora com comp/acab/faminto).

Testes: `node tests/run-tests.mjs` (40 testes), incluindo migração
única/excedente >100, consumo/faminto/retoma, entrega atômica/clique
duplo, venda sem tocar o reservado, compra vs capacidade/dinheiro,
offline completo, simulação de 30 min e primeira sessão.
Simulação (só starter, sem deslocamento): 1ª entrega aos 34s de
produção; em 30 min, 54 entregas e saldo R$ 82.900 — margem do pedido
(R$ 15/un) vs componente (R$ 1/un) infla rápido; revisar preços/custos
antes de escalar o conteúdo. Validação no iPhone ainda pendente.

## VS06 v18 — Confiabilidade (VS06-B) + Colisão (C1) — local, aguardando publicação
Build `VS06-v18-20270102` (constante única em `src/config/gameConfig.js`;
chip do HUD, diagnóstico, cache do SW e `?v=` derivam dela).

VS06-B:
- Autosave com dirty flag a cada 2s quando alterado + flush em
  `visibilitychange` (hidden) e `pagehide`; build/entrega persistem na hora.
- Backup do último snapshot válido (`fernanda-care-save-v1-backup`);
  load tenta principal → backup → padrão.
- Schema v4 com `lastSavedAt` (sem ganho offline ainda — C2) e saneamento
  (saldo ≥ 0, tipos do catálogo, ids únicos, limites); migração v3/legada.
- `?debug=perf`: overlay com build, cache ativo, FPS médio/instantâneo,
  frame time, draw calls, triângulos, DPR e estado WebGL.
- Erro de CDN/carregamento com mensagem e botão de retry (watchdog no
  index.html); strings de versão corrigidas; toast acima do painel;
  exibição do pedido clampada em 100.
- Service worker network-first com cache derivado do BUILD_ID e
  atualização controlada (aviso para recarregar, sem trocar recursos no
  meio da sessão).

C1:
- Colisão AABB XZ + jogador círculo r=0.45, deslize por eixo, diagonal
  normalizada, spawn seguro fora de obstáculo, push-out ao construir
  estação onde o jogador estava. Colliders estáticos (galpão, linha fixa,
  bancada, pallets, tambores, cones, árvores, carros, postes, cerca) e
  dinâmicos das estações compradas (grade compartilhada com Buildings.js).
  Contornos visíveis só com `?debug=perf`.

Economia/gameplay inalterados nesta leva. Testes: `node tests/run-tests.mjs`
(29 testes). Validação visual/performance no iPhone ainda pendente —
publicação e conferência no aparelho são os próximos passos.

## VS06 v17 — 3D Factory Stations
- Added persistent 3D station meshes for starter, molding, PCB, calibration and warehouse types.
- Stations sync from saved building list at startup and after purchase.
- Each station has a marked bay, conveyor/rollers, station-specific silhouette and status lamp.
- Existing economy, order logic, controls, camera and character systems retained.
- Visual placement and mobile performance require live browser/iPhone validation.
