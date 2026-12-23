import { stadium } from '../src/sim/arena'; import { Car } from '../src/sim/car'; import { MONSTER_TRUCK } from '../src/sim/data'; import { World } from '../src/sim/world'; import { Rng } from '../src/sim/vec'; import { poseOf, setUpright } from '../src/sim/pose';
/**
 * Five minutes of Big Doris on one dome floor, minute by minute: does it get worse as the ruts build up, and does she
 * ever stick out in the open? node checks/go.mjs long [soft: 0 hard, 1 ruts] [seed]
 */
const soft=+(process.argv[2] ?? 1), seed=+(process.argv[3] ?? 1); const a=stadium(1,soft), w=new World(a,'sandbox',seed), s=a.spawns[0], c=new Car(MONSTER_TRUCK,'Y','#fff',1,s.p,s.angle), r=new Rng(seed*31); w.cars.push(c); w.invincible.add(c.id); w.stand();
const T={over:0,speed:0,stuck:0,shake:0,air:0,wheelie:0}; let steer=0, until=0, still=0, was=0, back=0, tip=false; const out:string[]=[], where:string[]=[];
for(let i=0;i<60*60*5;i++){const t=i/60; if(t>until){until=t+r.range(.3,1.5);steer=r.pick([-1,-.5,0,0,0,.5,1]);} const p=poseOf(c); if(p.settled) setUpright(c,a,w.cars); if(p.tipped&&!tip&&Math.abs(c.roll)>.8) T.over++; tip=p.tipped; if(p.stand>0) T.wheelie+=1/60;
 if(c.speed<.7&&!p.tipped) still+=1/60; else still=0; if(still>1.2){still=0;back=t+1.5;T.stuck++; where.push(a.inside(c.pos,5)&&!a.jumps!.some(j=>Math.hypot(j.p.x-c.pos.x,j.p.y-c.pos.y)<13)?'open':'edge');}
 w.step(1/60,new Map([[c.id,{throttle:t<back?0:1,brake:t<back?1:0,steer,handbrake:false}]])); w.events=[]; T.speed+=c.speed/3600; if(c.air>0)T.air+=1/60; else T.shake+=Math.abs(c.vz-was)/3600*60/9.81; was=c.vz;
 if(i%3600===3599){out.push(`over ${T.over} speed ${T.speed.toFixed(1)} reversed ${T.stuck} shake ${T.shake.toFixed(2)}g air ${T.air.toFixed(0)} wheelie ${T.wheelie.toFixed(1)}`);for(const k in T)(T as any)[k]=0;}}
console.log(`soft ${soft} seed ${seed}\n  `+out.join('\n  ')+' open '+where.filter(q=>q==='open').length+' of '+where.length);
