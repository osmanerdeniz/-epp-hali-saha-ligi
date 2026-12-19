const positions = [
  {
    "code": "KL",
    "name": "Kaleci",
    "weights": {
      "saves": 65,
      "positioning": 15,
      "ball_control": 10,
      "passing": 10
    }
  },
  {
    "code": "DF",
    "name": "Defans",
    "weights": {
      "defending": 40,
      "positioning": 20,
      "effort": 15,
      "teamwork": 10,
      "stamina": 10,
      "speed": 5
    }
  },
  {
    "code": "OS",
    "name": "Orta saha",
    "weights": {
      "passing": 25,
      "ball_control": 20,
      "teamwork": 20,
      "stamina": 10,
      "positioning": 10,
      "dribbling": 10,
      "effort": 5
    }
  },
  {
    "code": "FV",
    "name": "Forvet",
    "weights": {
      "shooting": 30,
      "attack": 30,
      "speed": 15,
      "dribbling": 10,
      "ball_control": 10,
      "positioning": 5
    }
  }
];

// Position suitability is a derived score only. Keep the original criteria
// and overall score unchanged; apply the same rule to locked baseline and
// match-adjusted season scores. Split the 20% reduction symmetrically for
// midfield and goalkeeper, preserving the existing balanced total.
export const positionFactors = {
  DF: { DF: 1.20, FV: 0.85, OS: 0.95, KL: 1 },
  FV: { DF: 0.85, FV: 1.20, OS: 0.95, KL: 1 },
  OS: { DF: 0.90, FV: 0.90, OS: 1.20, KL: 1 },
  KL: { DF: 14/15, FV: 14/15, OS: 14/15, KL: 1.20 }
};

export function getPositions(scores, preferredCode){
  const factors = positionFactors[preferredCode];
  return positions.flatMap(p=>{
    const entries=Object.entries(p.weights);
    if(entries.some(([key])=>scores?.[key]==null||!Number.isFinite(Number(scores[key]))||Number(scores[key])<1||Number(scores[key])>10))return [];
    const rawFit=entries.reduce((sum,[key,weight])=>sum+Number(scores[key])*weight,0)/100;
    const weightedFit=rawFit*(factors?.[p.code]??1);
    return [{code:p.code,name:p.name,fit:Math.min(10,weightedFit),weightedFit}];
  }).sort((a,b)=>b.fit-a.fit || b.weightedFit-a.weightedFit);
}

// Baseline remains immutable; use the same formula independently on both.
export function getPositionProgress(initial, current, preferredCode, ready=true){
  return ready ? {
    initial: getPositions(initial, preferredCode),
    current: getPositions(current ?? initial, preferredCode)
  } : {initial: [], current: []};
}
