const LIMIT=300, SEPARATOR='\n\nTexto anexado:\n';
export function mountComposer(host,{onAsk}){
 host.innerHTML='<form class="pc-form"><div class="pc-context" hidden><label>Texto a enviar com a pergunta <textarea rows="2" maxlength="300"></textarea></label><button type="button" class="pc-remove" aria-label="Remover texto anexado">Remover</button></div><div class="pc-pill"><img class="pc-logo" src="../planta_logo.png" alt="Planta Smart Homes"><input class="pc-input" type="text" autocomplete="off" maxlength="300" aria-label="Perguntar à Planta" placeholder="Pergunta à Planta…"><input type="file" class="pc-file" hidden accept=".txt,text/plain"><button type="button" class="pc-attach" aria-label="Anexar ficheiro de texto" title="Anexar texto (.txt)"></button><button type="button" class="pc-mic" aria-label="Ditar pergunta" title="Ditar pergunta" hidden></button><button type="submit" class="pc-send" aria-label="Enviar pergunta" title="Enviar pergunta"></button></div><small class="pc-status" role="status" aria-live="polite"></small></form>';
 const $=s=>host.querySelector(s), form=$('.pc-form'), input=$('.pc-input'), file=$('.pc-file'), context=$('.pc-context'), excerpt=$('textarea'), status=$('.pc-status'), mic=$('.pc-mic'), send=$('.pc-send'),attach=$('.pc-attach');
 const icon=(el,paths)=>{el.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>'};
 icon(attach,'<path d="M9 15l7-7a2 2 0 0 0-3-3l-8 8a4.25 4.25 0 0 0 6 6l9-9"/>');
 icon(mic,'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>');
 icon(send,'<path d="M12 19V5m-6 6 6-6 6 6"/>');
 let attached=false,busy=false,listening=false,rec=null,loading=false;
 const payload=()=>input.value.trim()+(attached?SEPARATOR+excerpt.value.trim():'');
 function sync(){
  const size=payload().length;
  send.disabled=busy||loading||!input.value.trim()||(attached&&!excerpt.value.trim())||size>LIMIT;
  input.disabled=busy;excerpt.disabled=busy;attach.disabled=busy||loading;mic.disabled=busy||loading;$('.pc-remove').disabled=busy;
  if(attached)status.textContent=size>LIMIT?'Reduz o texto em '+(size-LIMIT)+' caracteres.':size+' de '+LIMIT+' caracteres para o assistente.';
 }
 function remove(){attached=false;context.hidden=true;excerpt.value='';file.value='';status.textContent='';sync()}
 attach.onclick=()=>file.click();
 $('.pc-remove').onclick=()=>{remove();input.focus()};
 file.onchange=async()=>{
  const f=file.files?.[0];if(!f)return;
  if(!/\.txt$/i.test(f.name)){status.textContent='Escolhe um ficheiro .txt.';file.value='';return}
  loading=true;sync();
  try{
   const txt=(await f.slice(0,4096).text()).trim();
   if(!txt||txt.includes('\u0000'))throw Error();
   attached=true;context.hidden=false;excerpt.value=txt.slice(0,Math.max(1,LIMIT-SEPARATOR.length-input.value.trim().length-1));
   status.textContent='';excerpt.focus();
   context.querySelector('label').firstChild.textContent='Excerto de '+f.name+' a enviar com a pergunta ';
  }catch{status.textContent='Escolhe um ficheiro de texto legível.'}finally{file.value='';loading=false;sync()}
 };
 input.oninput=excerpt.oninput=()=>{status.textContent='';sync()};
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(Speech){
  mic.hidden=false;mic.onclick=()=>{
   if(listening){rec?.stop();return}
   rec=new Speech();rec.lang='pt-PT';rec.interimResults=false;rec.continuous=false;
   rec.onstart=()=>{listening=true;mic.setAttribute('aria-pressed','true');status.textContent='A ouvir…'};
   rec.onresult=e=>{const phrase=e.results?.[0]?.[0]?.transcript||'';input.value=(input.value+' '+phrase).trim().slice(0,LIMIT);status.textContent='Revê a pergunta antes de enviar.';sync()};
   rec.onerror=e=>{status.textContent=e.error==='not-allowed'?'Permite o microfone no navegador ou escreve a pergunta.':'O ditado foi interrompido. Podes escrever a pergunta.'};
   rec.onend=()=>{listening=false;mic.setAttribute('aria-pressed','false');if(status.textContent==='A ouvir…')status.textContent=''};
   try{rec.start()}catch{status.textContent='O ditado está indisponível neste momento.'}
  };
 }
 form.onsubmit=async e=>{
  e.preventDefault();sync();if(send.disabled)return;const text=payload();
  if(listening)rec.stop();busy=true;sync();
  try{const accepted=await onAsk(text);if(accepted===false){status.textContent='A mensagem ficou guardada na caixa para voltares a enviar.'}else{input.value='';remove()}}
  catch{status.textContent='Falha no envio. A pergunta ficou na caixa.'}
  finally{busy=false;sync()}
 };
 sync();
 return {focus:()=>input.focus()};
}
