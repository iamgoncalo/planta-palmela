const guides = [
  { id: 'house', name: 'Lia', role: 'Guia da Casa do Pai Natal', zone: 'Z03',
    hello: 'Olá! Sou a Lia. Queres descobrir a Casa do Pai Natal?',
    topics: [['Onde fica?', 'A Casa do Pai Natal está junto ao palco, no lado do presépio. Queres vê-la no mapa?'], ['O que posso procurar?', 'Procura a casa e o palco na planta. Qual dos dois tem a base mais comprida? É o palco!']] },
  { id: 'tree', name: 'Noa', role: 'Guia da árvore de Natal', zone: 'Z05',
    hello: 'Sou o Noa. Do alto da minha árvore imaginária avisto o comboio!',
    topics: [['Onde está o comboio?', 'Na planta, a estação do comboio fica perto da árvore de Natal. Podemos brincar às viagens na estação.'], ['O que há por perto?', 'Procura o carrossel e a árvore. O carrossel dá voltas, mas o comboio segue pelo seu percurso.']] },
  { id: 'stage', name: 'Sol', role: 'Guia do coreto', zone: 'Z07',
    hello: 'Chamo-me Sol. Vamos procurar formas no Largo?',
    topics: [['Que forma tem o coreto?', 'Visto de cima, o coreto tem vários lados. Experimenta passar do mapa 3D para a planta 2D.'], ['Onde estão as oficinas?', 'A planta do festival assinala uma tenda de oficinas junto ao palco. A agenda indica os dias com atividades.']] }
];
const rounds = [
  { title: 'Descobre a distância', ask: 'O comboio anda 2 metros por segundo durante 6 segundos. Quantos metros percorre?', choices: ['3 m','12 m','8 m'], answer: 1, hint: 'Conta de dois em dois, seis vezes.', why: '2 m/s × 6 s = 12 m.' },
  { title: 'Descobre o tempo', ask: 'O trajeto mede 15 metros. A 3 metros por segundo, quantos segundos dura a viagem?', choices: ['5 s','12 s','45 s'], answer: 0, hint: 'Quantos grupos de 3 metros cabem em 15 metros?', why: '15 m ÷ 3 m/s = 5 s.' },
  { title: 'Descobre a velocidade', ask: 'O comboio percorre 12 metros em 4 segundos. Quantos metros anda em cada segundo?', choices: ['8 m/s','48 m/s','3 m/s'], answer: 2, hint: 'Divide 12 metros em quatro partes iguais.', why: '12 m ÷ 4 s = 3 m/s.' }
];

export function mountFamily(host, {onClose, onAsk, onZone}) {
  let guide = 0, topic = -1, round = 0, response = '', solved = false, hint = false, page = 'guide', root;
  function close() {
    if(root?.parentNode === host) root.remove();
    root = null;
  }
  function button(label, action, cls='') {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.className = cls; b.onclick = action; return b;
  }
  function text(tag, value, cls) {
    const el = document.createElement(tag); el.textContent = value;
    if(cls)el.className = cls;
    return el;
  }
  function newRound(n) { round=n; response=''; solved=false; hint=false; page='train'; draw(true); }
  function draw(focus=false){
    if (!root || root.parentNode!==host) return;
    root.replaceChildren();
    const header=document.createElement('header');
    header.append(text('span','Em família','fam-label'),button('Fechar',onClose,'fam-quiet'));
    root.append(header);
    const card=document.createElement('article');
    const actions=document.createElement('div');actions.className='fam-actions';
    const footer=document.createElement('footer');
    let heading;
    if(page==='guide'){
      const g=guides[guide];
      heading=text('h2',g.name);
      card.append(text('small','Personagem fictícia · '+g.role),heading,text('p',topic<0?g.hello:g.topics[topic][1]));
      g.topics.forEach(([label],i)=>actions.append(button(label,()=>{topic=i; draw(true)},topic===i?'fam-selected':'')));
      actions.append(button('Ver zona no mapa',()=>onZone(g.zone)));
      if(onAsk)actions.append(button('Perguntar à Planta',()=>onAsk('O que há na agenda do festival para crianças?')));
      footer.append(button('Mudar de guia',()=>{guide=(guide+1)%guides.length;topic=-1;draw(true)}),button('Jogo do comboio',()=>newRound(0),'fam-primary'));
    }else if(page==='train'){
      const r=rounds[round];
      heading=text('h2',r.title);
      card.append(text('small','Viagem imaginária · '+(round+1)+' de '+rounds.length),heading,text('p',r.ask));
      actions.classList.add('fam-answers');
      const status=text('p',response || (hint?r.hint:''),'fam-feedback');status.setAttribute('role','status');
      r.choices.forEach((v,i)=>{const b=button(v,()=>{
        if(solved)return;
        if(i===r.answer){solved=true;response='Acertaste! '+r.why;
          actions.querySelectorAll('button').forEach(x=>{x.disabled=true}); b.classList.add('fam-selected');
          next.hidden=false;next.focus();
        }else{response='Tenta outra vez. '+r.hint}
        status.textContent=response;
      });actions.append(b)});
      const next=button(round===rounds.length-1?'Concluir':'Próximo desafio',()=>{if(round<rounds.length-1)newRound(round+1);else{page='done';draw(true)}},'fam-primary');
      next.hidden=true;
      footer.append(button('Guias',()=>{page='guide';draw(true)}),button('Pista',()=>{hint=true;status.textContent=solved?response:r.hint}),next);
      root.append(card,actions,status,footer);
      if(focus){heading.tabIndex=-1;heading.focus()}return;
    }else{
      heading=text('h2','Viagem completa!');
      card.append(text('small','Estação do comboio'),heading,text('p','Calculaste a distância em metros, o tempo em segundos e a velocidade em metros por segundo.'));
      actions.append(button('Outra viagem',()=>newRound(0),'fam-primary'),button('Voltar aos guias',()=>{page='guide';draw(true)}));
    }
    root.append(card,actions,footer);
    if(focus){heading.tabIndex=-1;heading.focus()}
  }
  function open(id='house'){
    close();root=document.createElement('div');root.className='fam-panel';host.replaceChildren(root);
    const found=guides.findIndex(g=>g.id===id);guide=found<0?0:found;topic=-1;page='guide';
    if(['train','comboio','EST-COMBOIO-ESTACAO'].includes(id))newRound(0);else draw(true);
  }
  return {open,close};
}
