import {readFile, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {sample} from '../src/sample.js'
const read = name => readFile('dist/' + name, 'utf8')
let html = await read('index.html')
const script = html.match(/<script [^>]*src="\.\/(assets\/[\w.-]+\.js)"[^>]*><\/script>/)
const style = html.match(/<link [^>]*href="\.\/(assets\/[\w.-]+\.css)"[^>]*>/)
if (!script || !style) throw new Error('Expected a single local JS and CSS bundle')
const js = (await read(script[1])).replace(/<\/script/gi, '<\\/script').replace(/\r\n?/g,'\n')
const css = await read(style[1])
const hash = createHash('sha256').update(js).digest('base64')
const connect=process.argv.includes('--shared')?'self':'none'
html = html.replace(script[0], () => '<script type="module">'+js+'</script>')
           .replace(style[0], () => '<style>'+css+'</style>')
           .replace('<head>', () => '<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'sha256-'+hash+'\'; base-uri \'none\'; form-action \'none\'; connect-src \''+connect+'\'">')
const notices = (await Promise.all(['LICENSE','THIRD_PARTY_NOTICES.md'].map(path => readFile(path, 'utf8'))))
  .join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
html = html.replace('</body>', () => '<template id="licenses">'+notices+'</template></body>')
if (/<(?:script|link)[^>]*(?:src|href)="(?!data:)/.test(html)) throw new Error('Unexpected external asset')
await writeFile('dist/index.html',html)
console.log('Standalone HTML', Buffer.byteLength(html), 'bytes')
if(process.argv.includes('--shared')){
  await writeFile('dist/sample.json',JSON.stringify(sample))
  const page=gzipSync(html,{level:9,memLevel:7})
  await writeFile('dist/index.html.gz',page)
  console.log('Shared gzip',page.length,'bytes')
}
