// Explicit signals for human review only. Never use this to determine guilt.
const rules:[string,RegExp][]=[
  ["Possible trapping or hunting",/\b(snare[s]?|poach(?:er|ers|ing|ed)?|hunting|gunshots?|animal traps?|shikar|शिकार)\b/i],
  ["Possible wildlife trade",/\b(ivory|wildlife trade|smuggling|tusks? for sale|illegal sale|trafficking)\b/i],
  ["Possible habitat damage",/\b(illegal logging|tree cutting|forest fire|deforestation|encroachment)\b/i],
  ["Possible injury",/\b(bleeding|injured|wounded|entangled|limping)\b/i],
  ["Possible conflict",/\b(crop damage|attack(?:ed|ing)?|livestock|raided|collision)\b/i]
];
export function triage(notes:string){
  return rules.flatMap(([label,re])=>{
    const match=notes.match(re);
    return match?[label+" · "+match[0]]:[];
  });
}
