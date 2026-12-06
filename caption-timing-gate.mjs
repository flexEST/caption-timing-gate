import {readFileSync} from 'node:fs';

const usage = 'Usage: node caption-timing-gate.mjs <file.srt> [--max-cps 20] [--min-ms 700] [--video-ms 60000] [--json]';
function parseTime(str, ordinal) {
  const m = /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(str);
  if (!m) throw Error('Cue '+ordinal+': invalid timestamp '+str);
  const times = m.slice(1).map(Number);
  const ms = ((times[0]*60+times[1])*60+times[2])*1000+times[3];
  if (!Number.isSafeInteger(ms)) throw Error('Cue '+ordinal+': timestamp exceeds safe range');
  return ms;
}
const entityMap = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function visibleText(s) {
  return s.replace(/<\/?(?:b|i|u|s|font)(?:\s+[^<>]*)?>/gi,'')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi,(v)=>{
      const e=v.slice(1,-1).toLowerCase();
      if (e[0]!=='#') return entityMap[e];
      const cp=e[1]==='x'?parseInt(e.slice(2),16):Number(e.slice(1));
      return cp>0&&cp<=0x10ffff&&(cp<0xd800||cp>0xdfff)?String.fromCodePoint(cp):v;
    }).replace(/\s+/gu,' ').trim();
}
function audit(input,opt) {
  const src = input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if (!src) throw Error('No cues found');
  const segmenter = new Intl.Segmenter('und',{granularity:'grapheme'});
  const issues=[], seen=new Set();
  let latest=null, previous=null; const ranges=[];
  const add=(cue,code,detail)=>issues.push({cue,code,...detail});
  const blocks=src.split(/\n(?:[ \t]*\n)+/);
  for (const [i, block] of blocks.entries()) {
    const ordinal=i+1;
    const [id,timing,...payload]=block.split('\n');
    if (!/^\d+$/.test(id.trim())) throw Error('Cue '+ordinal+': expected numeric cue ID');
    const span=/^(\S+)\s+-->\s+(\S+)(?:[ \t]+.*)?$/.exec(timing?.trim()??'');
    if (!span) throw Error('Cue '+ordinal+': expected a start --> end timing line');
    const start=parseTime(span[1],ordinal),end=parseTime(span[2],ordinal);
    const key=id.trim().replace(/^0+(?=\d)/,'');
    if(seen.has(key)) add(ordinal,'duplicate-id',{id:key});
    seen.add(key);
    if(previous!==null&&start<previous) add(ordinal,'out-of-order',{start,previousStart:previous});
    previous=start;
    if(opt.videoMs!==undefined&&end>opt.videoMs) add(ordinal,'past-video',{end,videoMs:opt.videoMs});
    if(end<=start){add(ordinal,'invalid-duration',{start,end});continue;}
    ranges.push({cue:ordinal,start,end});
    const duration=end-start, text=visibleText(payload.join(' '));let characters=0;
    for(const part of segmenter.segment(text)) if(part.segment) characters++;
    if(!characters) add(ordinal,'empty-text',{});
    if(duration<opt.minMs) add(ordinal,'short-duration',{duration,minMs:opt.minMs});
    if(characters/duration*1000>opt.maxCps) add(ordinal,'fast-reading',{characters,duration,cps:Number((characters/duration*1000).toFixed(2)),maxCps:opt.maxCps});
  }
  // Sort only for the overlap sweep, so malformed file ordering does not invent overlaps.
  const ordered=ranges.sort((a,b)=>a.start-b.start||a.cue-b.cue);
  for(const current of ordered) {
    if(latest&&current.start<latest.end) add(current.cue,'overlap',{otherCue:latest.cue,overlapMs:Math.min(current.end,latest.end)-current.start});
    if(!latest||current.end>latest.end) latest=current;
  }
  issues.sort((a,b)=>a.cue-b.cue||(a.code<b.code?-1:a.code>b.code?1:0));
  return {cues:blocks.length,issues};
}
function main(args){
  if(args.length===1&&['--help','-h'].includes(args[0])){console.log(usage);return 0;}
  const opt={maxCps:20,minMs:700,json:false};let filename;
  for(let i=0;i<args.length;i++){
    const flag=args[i];
    const option={'--max-cps':'maxCps','--min-ms':'minMs','--video-ms':'videoMs'}[flag];
    if(flag==='--json'){opt.json=true;continue;}
    if(typeof option==='string'){
      const raw=args[++i],val=Number(raw);
      if(!/^\d+(?:\.\d+)?$/.test(raw??'')||!Number.isFinite(val)||val<=0||(option!=='maxCps'&&!Number.isSafeInteger(val)))throw Error('Invalid positive value for '+flag);
      opt[option]=val;
    } else if(flag.startsWith('-')||filename) throw Error('Unexpected argument: '+flag);
    else filename=flag;
  }
  if(!filename) throw Error(usage);
  const res=audit(readFileSync(filename,'utf8'),opt);
  if(opt.json) console.log(JSON.stringify(res,null,2));
  else {
    console.log(res.cues+' cue(s), '+res.issues.length+' timing finding(s)');
    for(const {cue,code,...details} of res.issues) console.log('Cue '+cue+': '+code+' '+Object.entries(details).map(([k,v])=>k+'='+v).join(' '));
  }
  return res.issues.length?1:0;
}
try {process.exitCode=main(process.argv.slice(2));}
catch(err){console.error(err.message);process.exitCode=2;}
