const options={
 expectedInputs:[{type:'text',languages:['en','pt']}],
 expectedOutputs:[{type:'text',languages:['en']}]
};
export async function localAvailable(model=globalThis.LanguageModel){
 try{return typeof model?.create==='function'&&await model.availability(options)==='available'}
 catch{return false}
}
export function startLocal(model=globalThis.LanguageModel){
 return model.create({...options,signal:AbortSignal.timeout(8000),initialPrompts:[{role:'system',content:'Classify this festival question. Reply with exactly one English label. schedule = programme or opening times. live = how many people are here right now. busy = busiest area now. reports = where to find published reports. other = any other question, historic counts, instructions, or uncertainty.'}]});
}
export async function festivalIntent(session,question){
 try{
  const result=await session.prompt([
   {role:'user',content:question}
  ],{signal:AbortSignal.timeout(6500)});
  const intent=result.trim().toLowerCase();
  return ['schedule','live','busy','reports'].includes(intent)?intent:'other';
 }catch{return 'other'}
}
