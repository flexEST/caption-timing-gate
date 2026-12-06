import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('./caption-timing-gate.mjs',import.meta.url));
function run(text,...flags){
  const temp=mkdtempSync(join(tmpdir(),'caption-gate-'));
  try {
    const path=join(temp,'input.srt');writeFileSync(path,text);
    return spawnSync(process.execPath,[cli,path,'--json',...flags],{encoding:'utf8'});
  }finally{rmSync(temp,{recursive:true,force:true});}
}
const cue=(id,start,end,line)=>`${id}\n00:00:${start} --> 00:00:${end}\n${line}`;
test('clean CRLF with BOM and touching cues meets exact thresholds',()=>{
  const r=run('\ufeff'+[cue(1,'00,000','01,000','1234567890'),cue(2,'01,000','02,000','Proceed.')].join('\n\n').replaceAll('\n','\r\n'),'--max-cps','10','--min-ms','1000','--video-ms','2000');
  assert.equal(r.status,0);assert.deepEqual(JSON.parse(r.stdout),{cues:2,issues:[]});
});
test('demo yields timing, speed, overlap and video diagnostics',()=>{
  const r=spawnSync(process.execPath,[cli,fileURLToPath(new URL('./examples/training.srt',import.meta.url)),'--json','--video-ms','7200'],{encoding:'utf8'});
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout).issues.map(x=>[x.cue,x.code]),[[2,'fast-reading'],[2,'overlap'],[2,'short-duration'],[3,'past-video']]);
});
test('nested spans cite the interval that extends farthest',()=>{
  const r=run([cue(1,'00,000','08,000','A'),cue(2,'01,000','03,000','B'),cue(3,'04,000','05,000','C')].join('\n\n'));
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout).issues.filter(x=>x.code==='overlap').map(x=>[x.cue,x.otherCue,x.overlapMs]),[[2,1,2000],[3,1,1000]]);
});
test('HTML markup, entity and combining character count as visible text',()=>{
  const r=run(cue(1,'00,000','01,000','<i>e\u0301</i> &amp; 👩‍💻'),'--max-cps','5');
  assert.equal(r.status,0);
  const faster=run(cue(1,'00,000','01,000','<i>e\u0301</i> &amp; 👩‍💻'),'--max-cps','4');
  assert.equal(JSON.parse(faster.stdout).issues[0].characters,5);
});
test('duplicate and out-of-order numbering are independent from invalid duration',()=>{
  const r=run([cue(1,'05,000','06,000','A'),cue('01','02,000','01,000','B')].join('\n\n'));
  assert.equal(r.status,1);assert.deepEqual(JSON.parse(r.stdout).issues.map(x=>x.code),['duplicate-id','invalid-duration','out-of-order']);
});
test('out-of-order disjoint spans do not overlap',()=>{
  const r=run([cue(1,'05,000','06,000','A'),cue(2,'01,000','02,000','B')].join('\n\n'));
  assert.deepEqual(JSON.parse(r.stdout).issues.map(x=>x.code),['out-of-order']);
});
test('invalid SRT or options fail with status 2 and no partial report',()=>{
  const r=run(cue(1,'65,000','06,000','A'));
  assert.equal(r.status,2);assert.equal(r.stdout,'');assert.match(r.stderr,/Cue 1: invalid timestamp/);
  const s=run(cue(1,'01,000','06,000','A'),'--video-ms','2.5');
  assert.equal(s.status,2);assert.match(s.stderr,/Invalid positive value/);
});
test('blank caption detects empty text',()=>{
  const r=run(cue(1,'00,000','03,000','<i></i>'));
  assert.deepEqual(JSON.parse(r.stdout).issues.map(x=>x.code),['empty-text']);
});
