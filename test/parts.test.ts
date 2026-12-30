// The larger parts of the engine, each tried on plain forms: things that fall and are tied, groups, panels, scenes, saves,
// caves, worlds in squares, several players. Every case plays a small world by script.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { create, play } from "../src/game/tools.js";
import { RUNTIME } from "../src/game/site.js";

const G = (body: string) => { const dir = mkdtempSync(join(tmpdir(), "game-")); create(dir, []); writeFileSync(join(dir, "game.js"), `export default (game) => {\n${body}\n};\n`); return dir; };
const part = (f: string): Promise<any> => import(pathToFileURL(join(RUNTIME, "engine", f)).href);
const cases = (what: string, base: string, l: [string, string, string][]) => test(what, async (t) => { for (const [name, body, script] of l) await t.test(name, async () => { const r = await play({ path: G(body.replace("$B", base)), script }); assert.ok(r.ok, r.text); }); });

cases("loose things", `game.ground({size:[40,40]});game.kind("c",{model:{box:[1,1,1]},loose:true});game.kind("b",{model:{ball:.4},loose:true});game.player({at:[0,9]});`, [
  ["stack stands and sleeps", `$Bfor(let i=0;i<8;i++)game.place("c",[0,i*1.02,0],{name:"c"+i});`,
    `wait 4\nexpect one("c7").pos.y>6.9\nexpect Math.hypot(one("c7").pos.x,one("c7").pos.z)<.05\nexpect one("c7").asleep`],
  ["hit stack topples", `$Bfor(let i=0;i<4;i++)game.place("c",[0,i*1.0,0],{name:"c"+i});game.on("k",()=>{one=game.one("c1");one.vel.x=9;});let one;`,
    `wait 2\ndo game.emit("k")\nwait 3\nexpect one("c3").pos.y<2.5`],
  ["over the edge tips", `game.ground({size:[20,20]});game.kind("c",{model:{box:[1,1,1]},loose:true});game.block({at:[0,0,0],size:[1,2,1]});game.place("c",[.6,2.05,0],{name:"c"});game.player({at:[0,8]});`,
    `wait 3\nexpect one("c").pos.y<1`],
  ["within the edge stays", `game.ground({size:[20,20]});game.kind("c",{model:{box:[1,1,1]},loose:true});game.block({at:[0,0,0],size:[1,2,1]});game.place("c",[.4,2.05,0],{name:"c"});game.player({at:[0,8]});`,
    `wait 3\nexpect one("c").pos.y>1.95`],
  ["player pushes", `$Bgame.place("c",[0,0]);`,
    `do one("player").pos.z=3\nlook 0,0\nhold forward 2\nexpect one("c").pos.z<-.5\nexpect one("c").pos.y<.05`],
  ["ball hits ball", `$Bconst a=game.place("b",[-3,0],{name:"x"}),b=game.place("b",[0,0],{name:"y"});game.after(.1,()=>{a.vel.x=6;});`,
    `wait 2\nexpect one("y").pos.x>.3`],
  ["ball at 60 m/s meets a thin wall", `$Bgame.block({at:[5,0,0],size:[.1,3,3]});const a=game.place("b",[-3,1,0],{name:"x"});a.vel.x=60;`,
    `wait 2\nexpect one("x").pos.x<5`],
  ["ramp: ball rolls, box stays on a gentle one, slides on a steep", `$Bgame.kind("r",{model:{ramp:[3,1,4]}});game.kind("s",{model:{ramp:[3,4,4]}});game.place("r",[0,0]);game.place("s",[6,0]);game.place("b",[-.8,1.6,1],{name:"x"});game.place("c",[.6,1.1,1],{name:"y"});game.place("c",[6,3.6,1],{name:"z"});`,
    `wait 4\nexpect one("x").pos.z<-3\nexpect one("y").pos.z>-.5\nexpect one("z").pos.z<-2`],
  ["lift carries box", `$Bgame.kind("l",{model:{box:[3,.3,3]}});const l=game.place("l",[0,0],{name:"l"});game.place("c",[0,.35,0],{name:"c"});game.after(1,()=>l.tween({y:3,x:4},2));`,
    `wait 4\nexpect Math.abs(one("c").pos.y-3.3)<.05\nexpect Math.abs(one("c").pos.x-4)<.2`],
  ["pendulum", `$Bconst a=game.place("b",[3,3,0],{name:"x"});globalThis.j=game.join(a,[0,3.4,0],{length:3});game.state.lo=9;game.state.d=0;game.update(()=>{game.state.lo=Math.min(game.state.lo,a.pos.x);game.state.d=Math.max(game.state.d,j.span);});`,
    `wait 3\nexpect state.lo<-2.3\nexpect state.d<3.06`],
  ["hinge door swings and stops at its limit", `$Bgame.kind("d",{model:{box:[1.6,2,.1]},loose:true});const d=game.place("d",[0,.05,0],{name:"d"});globalThis.j=game.join(d,[0,0,0],{kind:"hinge",at:[-.8,1,0],axis:[0,1,0],min:-90,max:90});d.push([0,0,60],{at:[.7,1,0]});game.state.m=0;game.update(()=>{game.state.m=Math.max(game.state.m,Math.abs(j.angle));});`,
    `wait 3\nexpect state.m>60 && state.m<93\nexpect Math.hypot(...[-.8,1,0].map((v,i)=>v-j.B.now()[i]))<.02`],
  ["chain of 10 holds", `$Bgame.kind("k",{model:{box:[.1,.4,.1]},loose:true,weight:2});let p=null;for(let i=0;i<10;i++){const e=game.place("k",[0,5-i*.4,0],{name:"k"+i});game.join(e,p??[0,5.4,0],{kind:"ball",at:[0,5.4-i*.4,0]});p=e;}const w=game.place("b",[0,.6,0],{name:"w"});game.join(w,p,{kind:"ball",at:[0,1.4,0]});w.vel.x=3;`,
    `wait 5\nexpect Math.hypot(one("w").pos.x,one("w").pos.y+.4-5.4,one("w").pos.z)<4.9`],
  ["rope snaps", `$Bconst w=game.place("c",[0,2,0],{name:"w"});game.join(w,[0,5,0],{length:2.5,breaks:900});game.on("snapped",()=>{game.state.s=1;});`,
    `wait 3\nexpect state.s===1\nexpect one("w").pos.y<.05`],
  ["spring bounces to rest", `$Bconst w=game.place("b",[0,2,0],{name:"w"});globalThis.j=game.join(w,[0,5,0],{kind:"spring",length:2,stiff:1.5});`,
    `wait 8\nexpect Math.abs(j.span-2.15)<.12`],
  ["motor hinge turns a wheel", `$Bgame.kind("m",{model:{box:[2,.2,.2]},loose:true});const w=game.place("m",[0,3,0],{name:"w"});globalThis.j=game.join(w,[0,0,0],{kind:"hinge",at:[0,3.1,0],axis:[0,0,1],speed:180});`,
    `wait 3\nexpect Math.abs(Math.abs(one("w").whirl[2])-180)<4`],
  ["player hangs on a rope", `$Bgame.on("go",()=>{const p=game.one("player");p.pos.x=2;p.pos.y=4;p.pos.z=0;p.onGround=false;globalThis.j=game.join(p,[0,8,0],{length:4});});game.state.x=9;game.update(()=>{if(globalThis.j)game.state.x=Math.min(game.state.x,game.one("player").pos.x);});`,
    `do game.emit("go")\nwait 3\nexpect one("player").pos.y>1\nexpect state.x<-1`],
  ["floating box carries the player", `game.ground({size:[40,40],height:(x,z)=>Math.hypot(x,z)<12?-3:1,water:0});game.kind("r",{model:{box:[3,.6,3]},floats:true});game.place("r",[0,-.3,0],{name:"r"});game.player({at:[0,.5,0]});`,
    `wait 3\nexpect Math.abs(one("r").pos.y+.35)<.2\nexpect one("player").pos.y>.05\ndo one("r").vel.x=3\nwait 1\nexpect Math.abs(one("player").pos.x-one("r").pos.x)<.5\nexpect one("r").pos.x>.5`],
  ["seesaw", `$Bgame.kind("p",{model:{box:[5,.2,1]},loose:true,weight:30});const p=game.place("p",[0,1,0],{name:"p"});globalThis.j=game.join(p,[0,1.1,0],{kind:"hinge",at:[0,1.1,0],axis:[0,0,1]});game.kind("w",{model:{box:[.5,.5,.5]},loose:true,weight:20});game.place("w",[2,1.25,0],{name:"w"});`,
    `wait 3\nexpect one("w").pos.y<.9`],
  ["held and dropped", `$Bconst c=game.place("b",[0,0],{name:"c"});game.after(.5,()=>game.one("player").hold(c));game.after(1,()=>game.one("player").drop(c));`,
    `wait 3\nexpect one("c").pos.y<.05 && one("c").asleep`],
  ["ground dug away under it", `$Bgame.place("c",[3,0],{name:"c"});game.after(1.5,()=>game.shape([3,0],{r:2.5,by:-2,soft:.3}));`,
    `wait 4\nexpect one("c").pos.y<-1.6`],
  ["thrown ball hits the player", `$Bconst b=game.place("b",[0,1,4],{name:"b"});b.vel.z=9;b.vel.y=2;game.on("bumped",(d)=>{if(d.into&&d.into.name==="player")game.state.h=1;});`,
    `wait 2\nexpect state.h===1\nexpect one("b").pos.z<9`],
  ["same twice, save and load", `$Bfor(let i=0;i<20;i++)game.place(i%2?"c":"b",[i%3*.4,i*1.1+.1,i%4*.3]);`,
    `wait 1`],
]);

cases("groups", `game.ground({size:[60,60]});game.kind("m",{model:{post:[.25,1.7]},walk:2});game.player({at:[25,25]});const L=(n,x,z)=>Array.from({length:n},(_,i)=>game.place("m",[x+i%4,z+Math.floor(i/4)]));`, [
  ["box walks far, stays together", `$BglobalThis.G=game.group(L(12,-20,-20),{form:"box"});G.to([15,10],{then:()=>{game.state.there=game.time;}});game.state.w=0;game.update(()=>{if(game.time>3&&G.moving)game.state.w=Math.max(game.state.w,G.lag);});`,
    `wait 40\nexpect state.there>0\nexpect state.w<1.3\nexpect G.lag<.2`],
  ["wedge through a door", `$Bgame.block({at:[0,0,-16],size:[1,3,28]});game.block({at:[0,0,16.5],size:[1,3,28.6]});globalThis.G=game.group(L(9,-15,-3),{form:"wedge"});G.to([12,0],{then:()=>{game.state.there=game.time;}});`,
    `wait 40\nexpect state.there>0\nexpect G.members.every(e=>e.pos.x>5)\nexpect G.lag<.25`],
  ["ring around one who walks", `$Bconst a=game.place("m",[-10,0],{name:"a"});a.walkTo([10,0]);globalThis.G=game.group(L(6,-14,-2),{form:"ring",gap:1.4});G.to(a);`,
    `wait 15\nexpect one("a").pos.x>9\nexpect G.members.every(e=>e.distance(one("a"))<4)`],
  ["flock of flyers stays together, off walls", `game.ground({size:[60,60]});game.kind("b",{model:{cone:[.15,.4]},fly:3,solid:false});game.block({at:[6,0,0],size:[1,8,10]});for(let i=0;i<40;i++)game.place("b",[-10+i%8*.6,3,Math.floor(i/8)*.6]);game.player({at:[25,25]});globalThis.G=game.group("b",{form:"flock",gap:.9,speed:4});game.after(4,()=>G.to([14,0]));game.state.in=0;game.update(()=>{for(const e of G.members)if(Math.abs(e.pos.x-6)<.45&&Math.abs(e.pos.z)<4.9&&e.pos.y<7.9)game.state.in++;});`,
    `wait 4\nexpect Math.max(...G.members.map(e=>Math.hypot(e.pos.x-G.center.x,e.pos.z-G.center.z)))<9\nwait 14\nexpect Math.hypot(G.center.x-14,G.center.z)<5\nexpect Math.min(...G.members.flatMap((a,i)=>G.members.slice(i+1).map(b=>Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y,a.pos.z-b.pos.z))))>.1\nexpect state.in<30`],
  ["flock on the ground flees", `$BglobalThis.G=game.group(L(12,0,0),{form:"flock",gap:1,speed:1.5,shy:{from:"player",far:6}});`,
    `wait 3\ndo one("player").pos.x=-3;one("player").pos.z=1\nwait 4\nexpect G.members.every(e=>e.distance(one("player"))>3.5)`],
  ["mud is gone around, and slow", `game.paints({a:{color:"#808080"},mud:{color:"#403020",walk:.25}});game.ground({size:[60,60],paint:(x,z)=>Math.abs(x)<3&&Math.abs(z)<6?"mud":"a"});game.kind("m",{model:{post:[.25,1.7]},walk:2});const e=game.place("m",[-8,0],{name:"e"});e.walkTo([8,0]);game.state.in=0;game.update(()=>{if(Math.abs(e.pos.x)<3&&Math.abs(e.pos.z)<6)game.state.in++;});const f=game.place("m",[0,-3],{name:"f"});f.walkTo([0,3]);game.player({at:[25,25]});`,
    `wait 2\nexpect one("f").pos.z<-1.5\nwait 12\nexpect one("e").pos.x>7.5\nexpect state.in<60`],
  ["hears near, not far, less through a wall", `game.ground({size:[60,60]});game.kind("m",{model:{post:[.25,1.7]},walk:2,hears:(e,s)=>{e.data.h=s.loud;}});game.player({at:[25,25]});const L=(n,x,z)=>Array.from({length:n},(_,i)=>game.place("m",[x+i%4,z+Math.floor(i/4)]));game.place("m",[3,0],{name:"a"});game.place("m",[-9,0],{name:"b"});game.block({at:[0,0,3],size:[8,3,.4]});game.place("m",[0,6],{name:"c"});game.after(1,()=>game.loud([0,0],{reach:8,what:"x"}));`,
    `wait 2\nexpect one("a").data.h>.5\nexpect one("b").data.h===undefined\nexpect one("c").data.h===undefined`],
  ["cover", `$Bgame.block({at:[0,0,0],size:[4,2.5,.5]});const e=game.place("m",[1,3],{name:"e"});game.after(.5,()=>{const c=e.cover([0,8]);game.state.c=[c.x,c.z];e.walkTo(c);});`,
    `wait 5\nexpect one("e").pos.z<-.3\nexpect Math.abs(one("e").pos.x)<2`],
]);

cases("panels, saves, scenes, words", `game.ground({size:[40,40]});game.kind("a",{label:"Thing A",model:{box:[.4,.6,.4]}});game.kind("m",{model:{post:[.25,1.7]},walk:2});game.player({at:[0,0]});`, [
  ["panel press and key", `$Bgame.state.n=0;game.panel("bag",()=>[{slots:[{icon:"a",count:game.state.n,do:()=>game.state.n++},null],across:4},{press:"Add ten",do:()=>{game.state.n+=10;},off:game.state.n>20}],{key:"i",title:"Bag"});`,
    `press bag\nexpect game.opened("bag")\nsee\npress Add ten\npress "Thing A"\nexpect state.n===11\nhold forward 1\nexpect one("player").pos.z<.1\npress bag\nexpect !game.opened("bag")\nhold forward 1\nexpect Math.hypot(one("player").pos.x,one("player").pos.z)>1`],
  ["menu stops the world", `$Bgame.state.t=0;game.every(.5,()=>game.state.t++);`,
    `wait 1.1\npress menu\nwait 2\nexpect state.t===2\nsee\npress Keys\npress Back\npress Continue\nwait 1.1\nexpect state.t===4`],
  ["store restore", `$Bconst e=game.place("a",[3,0],{name:"e"});game.state.k=1;`,
    `do game.state.k=5;one("e").pos.x=7;game.store("one","here")\nwait 1\ndo game.state.k=9;one("e").pos.x=1\nwait 1\nexpect game.slots().length===1&&game.slots()[0].about==="here"\ndo game.restore("one")\nwait .1\nexpect state.k===5&&Math.abs(one("e").pos.x-7)<.01\ndo game.keep("best",3)\nrestart\nexpect game.kept("best")===3&&state.k===1`],
  ["texts", `$Bgame.texts({xx:{"Open it":"Zu","{n} left":"noch {n}","Thing A":"Ding"}});game.setting("language","xx");game.panel("p",()=>[{press:"Open it",do(){game.state.d=1;}},game.t("{n} left",{n:3})]);`,
    `see\npress Zu\nexpect state.d===1`],
  ["scene", `$Bgame.place("m",[5,5],{name:"m"});game.block({at:[5,0,2],size:[6,3,.3]});game.state.l=[];game.after(1,()=>game.scene(function*(s){s.cam({see:["player","m"]});yield s.say("m","hello",{secs:1});yield [s.walk("m",[8,8]),s.cam({at:[[0,3,0],[4,4,6],[10,3,10]],look:"m",secs:3}),s.walk("player",[2,6],{run:true})];game.state.l.push("w");const i=yield s.ask("m","which?",["x","y"]);game.state.l.push(i);const v=yield (function*(){yield .5;return 7;})();game.state.l.push(v);yield s.fade(1,.3);yield s.fade(0,.3);},{then:(k)=>game.state.l.push(k)}));`,
    `wait 1.5\nexpect game.inScene\nhold forward .3\nexpect Math.hypot(one("player").pos.x,one("player").pos.z)<.05\nwait until state.l.length>0 for 9\nexpect one("m").distance([8,8])<.3&&one("player").distance([2,6])<.4\nwait .1\nanswer 2\nwait 2\nexpect JSON.stringify(state.l)==='["w",1,7,false]'\nexpect !game.inScene`],
  ["scene skipped", `$Bgame.place("m",[5,5],{name:"m"});game.state.l=[];game.after(1,()=>game.scene(function*(s){yield 3;yield [s.walk("m",[8,8],{turn:90}),s.say("m","long",{secs:9})];game.state.l.push(1);yield s.until(()=>false,20);},{then:(k)=>game.state.l.push(k)}));`,
    `wait 1.5\npress menu\nwait .1\nexpect JSON.stringify(state.l)==='[1,true]'\nexpect one("m").distance([8,8])<.1&&one("m").turn===90`],
  ["pins and", `$Bgame.place("a",[0,4],{name:"e"});game.pin("e",{text:()=>"look "+game.state.q,edge:true});game.state.q=2;game.panel("s",[{press:"Buy",do(){},off:true},{bar:3,of:5,label:"Mana"}],{at:"left"});`,
    `see\nhold forward .5\nexpect Math.hypot(one("player").pos.x,one("player").pos.z)>.5`],
  ["camera on two", `$Bconst a=game.place("m",[0,3]),b=game.place("m",[0,-9]);game.camera({at:[a,b],far:6});`,
    `wait .1`],
]);

cases("caves", `game.paints({a:{color:"#7a8a5f",look:"tufts"},r:{color:"#8a7f78",look:"stones"},w:{color:"#6f6660",look:"grain"},f:{color:"#c08040",look:"boards"},fire:{color:"#f0a040"}});game.light({hour:10});
game.ground({size:[80,80],paint:"a",height:(x,z)=>7*Math.max(0,Math.min(1,(-z-4)/3))*Math.max(0,Math.min(1,(z+34)/3))});
globalThis.C=game.cave({line:[[0,0,0],[0,0,-10],[4,-1,-16],[0,-1,-24],[-6,0,-36]],wide:4,tall:3.2,paint:"r",walls:"w"});
game.kind("m",{model:{post:[.28,1.7]},walk:2.5});game.kind("bx",{model:{box:[.5,.5,.5],paint:"f"},loose:true});game.kind("lamp",{model:{post:[.05,1],paint:"fire"},light:{color:"#ffa050",power:1.4,range:8}});`, [
  ["walks through", `$Bgame.player({at:[0,4]});`,
    `go (-6,0,-38) run\nexpect one("player").pos.z<-37\nexpect one("player").pos.y<.5`],
  ["walls hold", `$Bgame.player({at:[0,0,-12]});`,
    `look left\nhold forward run 4\nexpect one("player").pos.y<1.5\nexpect one("player").pos.y>-2\nexpect C.inside("player")\nhold back run 4\nexpect C.inside("player")\nhold left run 3\nexpect C.inside("player")`],
  ["over it one walks on top", `$Bgame.player({at:[0,-14],view:"third"});`,
    `expect one("player").pos.y>6.9\nhold forward run 2\nexpect one("player").pos.y>6.5`],
  ["npc from inside to outside", `$Bgame.player({at:[20,20]});const [x,y,z]=C.at(16);const m=game.place("m",[x,y,z],{name:"m"});game.after(.5,()=>m.walkTo([0,6]));`,
    `wait 14\nexpect one("m").distance([0,6])<.4`],
  ["loose things lie in it", `$Bgame.player({at:[20,20]});const [x,y,z]=C.at(14);game.place("bx",[x,y+1.5,z],{name:"b"});const q=C.at(14);game.place("bx",[q[0],8,q[2]],{name:"top"});`,
    `wait 3\nexpect one("b").pos.y<0&&one("b").pos.y>-1.6\nexpect one("top").pos.y>6.8`],
  ["one cave right above another", `game.paints({a:{color:"#7a8a5f"},b:{color:"#c08040"}});game.ground({size:[80,80],paint:"a",height:(x,z)=>14*Math.max(0,Math.min(1,(34-Math.hypot(x,z))/4))});globalThis.A=game.cave({line:[[-37,0,0],[37,0,0]],wide:4,tall:3});globalThis.B=game.cave({line:[[0,6,-36],[0,6,36]],wide:4,tall:3,seed:3});game.kind("m",{model:{post:[.28,1.7]},walk:3});game.kind("bx",{model:{box:[.5,.5,.5],paint:"b"},loose:true});game.player({at:[-10,0,0]});game.place("bx",[0,1.5,.4],{name:"low"});game.place("bx",[.2,7.5,.4],{name:"high"});const m=game.place("m",[0,6,-12],{name:"m"});game.after(.2,()=>m.walkTo([0,6,12]));`,
    `look right\nhold forward run 5\nexpect one("player").pos.x>8\nexpect Math.abs(one("player").pos.y)<.8\nwait 6\nexpect one("m").pos.z>11&&Math.abs(one("m").pos.y-6)<.8\nexpect one("low").pos.y<.8\nexpect Math.abs(one("high").pos.y-6.1)<.6`],
  ["not seen or shot through rock", `$Bgame.player({at:[0,2]});const [x,y,z]=C.at(24);game.place("m",[x,y,z],{name:"m"});`,
    `expect !one("m").sees("player",{far:60,wide:360})\nexpect game.ray([0,1.5,2],[0,1.5,-30]).name==="ground"`],
]);

cases("a world in squares", `game.ground({size:[600,600]});game.kind("t",{model:{post:[.2,2]},life:3});game.kind("w",{model:{post:[.25,1.7]},walk:3});game.kind("d",{model:{box:[.4,.4,.4]},loose:true});
globalThis.R=game.regions({size:20,far:30,build:({x,z,random,inside})=>{for(let i=0;i<4;i++)game.place("t",[x+random.between(-8,8),z+random.between(-8,8)]);game.place("w",[x,z]);game.block({at:[x+5,0,z+5],size:[1,2,1]});}});game.player({at:[1,1]});`, [
  ["stands around, goes, comes back as left", `$B`,
    `expect R.up>8\nexpect game.all("t").length===R.up*4\ndo game.one("t").remove(); game.state.n=game.all("t").length; const e=game.all("t")[0]; e.life=1; game.state.name=e.name; game.state.x=e.pos.x\ndo one("player").pos.x=150\nwait 1\nexpect !game.has(state.name)\nexpect R.up<30\ndo one("player").pos.x=1\nwait 8\nexpect game.has(state.name)&&one(state.name).life===1&&one(state.name).pos.x===state.x\nexpect game.all("t").length===state.n`],
  ["who walks away is not doubled", `$Bgame.after(1,()=>{const w=game.one("w");w.walkTo([w.pos.x+45,w.pos.z+3]);game.state.w=w.name;});`,
    `wait 20\nexpect game.all("w").length===new Set(game.all("w").map(e=>e.name)).size\ndo one("player").pos.x=60\nwait 1\ndo one("player").pos.x=1\nwait 1\nexpect game.all("w").filter(e=>e.name===state.w).length<=1`],
  ["saved and restored", `$B`,
    `do const e=game.all("t")[2]; e.life=2; game.state.name=e.name; game.all("t")[5].remove(); game.state.n=game.all("t").length; game.store("a")\nwait 1\ndo one("player").pos.x=200; one(state.name).life=1\nwait 1\ndo game.restore("a")\nwait .2\nexpect one(state.name).life===2\nexpect game.all("t").length===state.n\nexpect Math.abs(one("player").pos.x-1)<.1`],
]);

cases("several players in one world", `game.ground({size:[60,60]});game.kind("k",{model:{box:[.3,.3,.3]},use(e,p){p.data.k=(p.data.k??0)+1;game.say("got it");e.remove();}});game.kind("z",{model:{box:[1,.05,1]},solid:false,enter(z,e){z.data.who=(z.data.who??"")+e.name+" ";}});game.kind("foe",{model:{post:[.3,1.7]},walk:2,update(e){e.data.after=game.who.name;}});`, [
  ["each has his own things", `$Bgame.place("k",[2,-3]);game.place("k",[0,-3]);game.player({at:[0,0],data:{k:0}});game.panel("bag",()=>[{text:"keys "+game.who.data.k}],{key:"b",title:"bag"});`,
    `join ann\nexpect game.players.length===2\nexpect one("player").label==="ann"\ngo k1\nuse k1\nexpect one("player").data.k===1\npress bag\nexpect game.opened("bag")\nas 1\nexpect !game.opened("bag")\nexpect one("player").data.k===0\ngo k2\nuse k2\nexpect one("player").data.k===1\nas ann\nleave\nexpect game.players.length===1\nexpect !game.has("player2")`],
  ["things turn to the nearest, zones know who", `$Bgame.place("foe",[-8,0]);game.place("foe",[12,0]);game.place("z",[6,-4],{name:"z"});game.player({at:[-6,0]});`,
    `join\ngo (10,0) run\nexpect one("foe2").data.after==="player2"\nexpect one("foe1").data.after==="player"\ngo (6,-4)\nwait .3\nexpect one("z").data.who==="player2 "`],
  ["both go to the next level, saves hold both", `game.kind("k",{model:{box:[.3,.3,.3]}});game.level("a",()=>{game.ground({size:[30,30]});game.player({at:[0,0],life:5});game.kind;});game.level("b",()=>{game.ground({size:[30,30]});game.player({at:[5,5]});});`,
    `join\ndo one("player").data.x=1; const k=game.place("k",[1,1]); one("player").hold(k); game.store("s")\ndo game.go("b")\nwait .2\nexpect game.levelName==="b"&&game.players.length===2\nexpect one("player").name==="player2"&&one("player").data.x===1&&one("player").holds.length===1\nexpect dist(game.players[0])>.5\ndo game.restore("s")\nwait .2\nexpect game.levelName==="a"&&game.players.length===2&&one("player").data.x===1`],
]);

cases("moving floors, joined caves, sight", ``, [
  ["a branch from the middle of a tunnel opens into it", `$Bgame.ground({size:[80,80],height:(x,z)=>9*Math.max(0,Math.min(1,(-z-4)/3))});game.cave({line:[[0,0,0],[0,0,-30]],wide:4,tall:3});game.cave({line:[[0,0,-15],[14,1,-18]],wide:3,tall:2.6});game.kind("m",{model:{post:[.25,1.7]},walk:3});game.place("m",[12,1,-17.6],{name:"m"}).walkTo([0,0,2]);game.player({at:[0,5]});`,
    `go (12,1,-17.6)\nexpect player.pos.y<2\ngo (0,0,-28)\nexpect player.pos.y<1\nwait 3\nexpect one("m").pos.z>1`],
  ["tunnels that cross at a slope are one hall there", `$Bgame.ground({size:[80,80],height:(x,z)=>9*Math.max(0,Math.min(1,(-z-4)/3))});game.cave({line:[[-16,1,-20],[16,-1,-20]],wide:4,tall:3,uneven:.8});game.cave({line:[[0,0,0],[2,.3,-34]],wide:3.4,tall:3,uneven:.8,seed:4});game.player({at:[0,5]});`,
    `go (-14,1,-20)\ngo (14,-1,-20)\ngo (2,.3,-32)\ngo (0,6)`],
  ["walking on a floor that hangs and tilts", `$Bgame.ground({size:[60,60],height:()=>-9});game.kind("raft",{model:{box:[8,.4,8]},loose:true,weight:4000});game.kind("post",{model:{box:[.4,.4,.4]},solid:false,hangs:true});const r=game.place("raft",[0,5,0],{name:"raft"});game.join(r,[0,6,0],{kind:"ball",at:[0,6,0],stiff:.5,damp:.5});game.player({at:[0,5.6,0]});`,
    `wait .5\ngo (2.5,5.4,-2) for 6\nexpect player.onGround\ngo (-2,5.4,2) for 6\nexpect player.onGround`],
  ["toward: leans there, and lets go in time", `$Bgame.ground({size:[60,60],height:()=>-9});game.kind("raft",{model:{box:[8,.4,8]},loose:true,weight:4000});game.kind("post",{model:{box:[.4,.4,.4]},solid:false,hangs:true});const r=game.place("raft",[0,5,0],{name:"raft"});game.join(r,[0,6,0],{kind:"ball",at:[0,6,0],stiff:.5,damp:.5});game.player({at:[0,5.6,0]});game.place("post",[2,6,0],{name:"mark"});`,
    `wait .5\ntoward mark for .5\nexpect player.pos.x>.8\ntoward (-20,0) for .3\nexpect player.pos.x<1.4\ntoward player.pos.x>0?[-3,0]:[3,0] for .4\nexpect Math.abs(player.pos.x)<2`],
  ["sight: where the eyes look, near and far", `$Bgame.ground({size:[60,60]});game.block({at:[0,0,-8],size:[4,4,1]});game.player({at:[0,0]});`,
    `look (0,1.6,-8)\nexpect Math.abs(game.sight({far:30}).at.z+7.5)<.05\nlook (20,1.6,0)\nexpect Math.abs(game.sight({far:9}).yaw-90)<3`],
  ["a flock stays inside of a cave", `$Bgame.ground({size:[80,80],height:(x,z)=>9*Math.max(0,Math.min(1,(-z-4)/3))});game.cave({line:[[0,0,0],[0,0,-16],[8,0,-30]],wide:4,tall:3});game.kind("fly",{model:{ball:.1},solid:false,hangs:true});for(let i=0;i<20;i++)game.place("fly",[(i%5)*.3-.6,1.2,-6-Math.floor(i/5)*.3]);game.player({at:[0,-3]});game.group(game.all("fly"),{form:"flock",gap:.4,speed:4}).to([7,1.4,-28]);`,
    `wait 9\nexpect game.all("fly").every(e=>e.pos.y>-.3&&e.pos.y<3.6)\nexpect game.all("fly").filter(e=>e.pos.z<-24).length>=18`],
  ["a panel with nothing to say is not there", `$Bgame.ground({size:[20,20]});game.player({at:[0,0]});game.state.on=false;game.panel("p",()=>game.state.on?["hello",{press:"go",do:()=>{game.state.on=false;}}]:null,{open:true,pause:true,close:false});game.after(1,()=>{game.state.on=true;});`,
    `hold forward .5\nexpect player.pos.z<-1\nwait .6\ndo state.t=time\nwait .5\nexpect time-state.t<.05\npress go\nwait .5\nexpect time-state.t>.4`],
]);

cases("timers over a save", "", [["those of the start go on where they were, none twice", `game.ground({size:[20,20]});game.player({at:[0,0]});game.state.a=0;game.state.b=0;game.after(1,()=>{game.state.a++;});game.after(4,()=>{game.state.b++;});game.every(.5,()=>{game.state.n=(game.state.n??0)+1;});`,
  `wait 2.1\nexpect state.n===4&&state.a===1\ndo game.store("x")\nwait 1\ndo game.restore("x")\nwait .2\nexpect state.n===4\nwait 1\nexpect state.n===6&&state.a===1&&state.b===0\nwait 1.2\nexpect state.b===1`]]);

test("sounds: which side, how loud, dull behind a wall", async () => {
  const { Game } = await part("engine.js"), { hear } = await part("sound.js"), g = new Game({}); g.begin((game: any) => { game.ground({ size: [80, 80] }); game.block({ at: [0, 0, 10], size: [10, 4, 0.5] }); game.player({ at: [0, 0] }); }); const H = (x: number, z: number) => hear(g, { far: 20 }, { x, y: 1, z });
  assert.ok(H(5, 0).pan > 0.5 && H(-5, 0).pan < -0.5 && Math.abs(H(0, -5).pan) < 0.01); assert.ok(H(0, -3).volume > H(0, -12).volume * 2); assert.equal(H(0, -30).volume, 0); assert.equal(H(0, -14).dull, 0); assert.ok(H(0, 14).dull > 0.8 && H(0, 14).volume < H(0, -14).volume);
});

test("a body with joints: looks, bends, plays a second clip on an arm, goes limp and gets up", async () => {
  const { Game } = await part("engine.js"), N: [string, number, number[]][] = [["root", -1, [0, 0, 0]], ["hip", 0, [0, 0.9, 0]], ["chest", 1, [0, 0.4, 0]], ["head", 2, [0, 0.25, 0]], ["sho_r", 2, [-0.2, 0.1, 0]], ["elb_r", 4, [0, -0.28, 0]], ["hand_r", 5, [0, -0.25, 0]], ["hp_l", 1, [0.1, 0, 0]], ["knee_l", 7, [0, -0.42, 0]], ["foot_l", 8, [0, -0.42, 0]], ["hp_r", 1, [-0.1, 0, 0]], ["knee_r", 10, [0, -0.42, 0]], ["foot_r", 11, [0, -0.42, 0]]];
  const info = { nodes: N.map(([name, up, t]) => ({ name, up, t, r: [0, 0, 0, 1], s: [1, 1, 1] })), clips: [{ name: "wave", secs: 1, loop: false, tracks: [{ node: 4, what: "r", times: [0, 0.5, 1], values: [0, 0, 0, 1, 0, 0, 0.7071, 0.7071, 0, 0, 0, 1] }] }], lo: [-0.3, 0, -0.15], hi: [0.3, 1.75, 0.15], tris: 100, calls: 1, lods: 0 };
  const g = new Game({ models: { m: info } }); g.begin((game: any) => { game.ground({ size: [40, 40] }); game.kind("m", { model: "m", walk: 1.4 }); game.place("m", [0, 0], { name: "a" }); game.player({ at: [0, 15] }); }); const a = g.one("a"), run = (s: number) => { for (let i = 0; i < s * 60; i++) g.step(); }, far = (x: string, y: string) => { const p = a.joint(x), q = a.joint(y); return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); };
  run(0.1); const h0 = a.joint("hand_r"); a.bend("sho_r", [0, 0, -90]); run(0.1); const h1 = a.joint("hand_r"); assert.ok(Math.abs(h1.y - a.joint("sho_r").y) < 0.05, "the arm lies level"); a.bend("sho_r", null); run(0.1); assert.ok(Math.abs(a.joint("hand_r").y - h0.y) < 1e-6);
  const bone = far("hip", "chest"); a.limp({ push: [60, 20, -60], at: [0, 1.4, 0] }); assert.ok(a.isLimp); let worst = 0; for (let i = 0; i < 300; i++) { g.step(); worst = Math.max(worst, Math.abs(far("hip", "chest") / bone - 1)); } assert.ok(worst < 0.12, `bones keep their length: ${worst}`); assert.ok(a.joint("head").y < 0.6, "it lies"); const s = JSON.parse(JSON.stringify(g.save())), y = a.joint("head"); g.load(s); const b = g.one("a"), q = b.joint("head"); assert.ok(b.isLimp && Math.hypot(q.x - y.x, q.y - y.y, q.z - y.z) < 0.05); b.rise(0.5); run(1.5); assert.ok(!b.isLimp && b.joint("head").y > 1.4);
});

test("over the wire: the same world on every machine, late ones too, and one that went wrong is put right", async () => {
  const [{ Game }, { Net }, { attach }, { memory }] = await Promise.all(["engine.js", "net.js", "relay.js", "ui.js"].map(part)), srv = createServer(), hub = attach(srv, { most: 3 }); await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); const url = `ws://127.0.0.1:${(srv.address() as any).port}/room/a`;
  const main = (game: any) => { game.ground({ size: [60, 60] }); game.kind("box", { model: { box: [0.5, 0.5, 0.5] }, loose: true }); game.kind("npc", { model: { post: [0.3, 1.7] }, walk: 2.5, update: (e: any) => { if (e.distance(game.who) > 2) e.walkTo(game.who); else e.stop(); } }); for (let i = 0; i < 4; i++) { game.place("box", [3 + i * 0.1, i * 0.6, -3]); game.place("npc", [-9 + i * 3, 12]); } game.player({ at: [0, 0], model: { post: [0.3, 1.7] } }); game.every(1, () => game.place("box", [game.random.between(-8, 8), 4, game.random.between(-8, 8)])); };
  const mk = (name: string) => new Net({ name, store: memory(), open: () => new (globalThis as any).WebSocket(url), make: (seed: number, keep: any) => { const g = new Game({ seed, keep }); g.begin(main); return g; } }), run = async (l: any[], secs: number, f: (n: any) => void = () => {}) => { const t0 = performance.now(); let k = 0; while (performance.now() - t0 < secs * 1000) { for (; (k * 1000) / 60 < performance.now() - t0; k++) for (const n of l) { f(n); n.beat(); } await new Promise((r) => setTimeout(r, 4)); } };
  const level = (X: any, Y: any) => { for (const n of [X, Y]) { n.back(); while (n.queue.length || n.half) n.play(1); } return X.tick === Y.tick ? [X.game.sum(), Y.game.sum()] : null; }, same = async (X: any, Y: any, all: any[]) => { for (let i = 0; i < 40; i++) { const l = level(X, Y); if (l) { l[0].forEach((v: number, k: number) => assert.ok(Math.abs(v - l[1][k]) < 0.1, `${l}`)); return; } await run(all, 0.03); } assert.fail("never at the same tick"); };
  try { const A = mk("ann"); await run([A], 0.6); const B = mk("bo"); await run([A, B], 0.8); assert.equal(A.state, "playing"); assert.equal(B.state, "playing"); assert.deepEqual(A.game.players.map((p: any) => p.label), ["ann", "bo"]); let most = 0, was: any = null; await run([A, B], 1.2, (n) => { n.input.move = n === A ? [0, 1] : [1, 0]; if (n === A) { if (was && n.shown) most = Math.max(most, Math.hypot(n.shown.x - was.x, n.shown.z - was.z)); was = n.shown && { ...n.shown }; } }); assert.ok(most < 0.12, `the own steps are even: ${most}`); await run([A, B], 0.3, (n) => { n.input.move = [0, 0]; }); assert.ok(A.game.players[0].pos.z < -2); await same(A, B, [A, B]); assert.equal(B.stats.repairs, 0);
    const C = mk("cy"); await run([A, B, C], 0.8); assert.equal(C.state, "playing"); await same(A, C, [A, B, C]); const D = mk("dora"); await run([A, B, C, D], 0.3); assert.equal(D.state, "full"); B.back(); B.game.state.wrong = 1; await run([A, B, C], 2.2); assert.ok(B.stats.repairs >= 1 && !("wrong" in B.game.state)); A.close(); await run([B, C], 0.5); assert.deepEqual(B.game.players.map((p: any) => p.label), ["bo", "cy"]); B.close(); C.close(); await new Promise((r) => setTimeout(r, 100)); assert.equal(hub.rooms.size, 0); } finally { hub.close(); srv.close(); }
});

test("a script with line breaks is cut at those only", async () => {
  const { spawnSync } = await import("node:child_process"), cli = join(import.meta.dirname, "../src/cli.js"), dir = G("game.ground({size:[9,9]});game.player({at:[0,0]});"), run = (s: string) => spawnSync(process.execPath, [cli, "game", "play", dir, "--script", s], { encoding: "utf8" });
  const a = run("do for (let i = 0; i < 2; i++) state.a = i\nexpect state.a === 1"), b = run("do state.a = 2; expect state.a === 2"); assert.equal(a.status, 0, a.stdout + a.stderr); assert.equal(b.status, 0, b.stdout + b.stderr);
});
