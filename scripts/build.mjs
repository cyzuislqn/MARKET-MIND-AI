import {mkdirSync,cpSync,readFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
mkdirSync('dist',{recursive:true})
for(const x of ['src','index.html','LICENSE-Lucide.txt'])cpSync('apps/web/'+x,'dist/'+x,{recursive:true})
for(const f of readdirSync('dist/src')){
 const p='dist/src/'+f
 if(f.endsWith('.js'))execFileSync(process.execPath,['--check',p])
 if(/SERVICE_ROLE|sb_secret_|postgres(ql)?:\/\/|eyJ[\w-]{30}/i.test(readFileSync(p,'utf8'))) throw Error('private data '+f)
}
console.log('Static client built in dist')
