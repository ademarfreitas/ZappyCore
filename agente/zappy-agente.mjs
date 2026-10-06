/**
 * Zappy Agente — impressora térmica e gaveta do PDV do Zappy Core.
 *
 * Roda no computador do caixa (Windows), escuta SÓ em 127.0.0.1:17890 e recebe
 * do PDV (no navegador) o cupom já pronto em ESC/POS. Manda direto para a
 * impressora — sem a janela de impressão — e o pulso da gaveta vai junto quando
 * o PDV pede (venda com dinheiro).
 *
 * Impressora (escolhida na tela "Impressora e gaveta" do PDV):
 *   windows:<nome>      USB/compartilhada, pelo spooler do Windows (modo RAW)
 *   rede:<ip>[:porta]   impressora de rede (porta 9100)
 *   serial:COM3         porta serial (9600 8N1)
 *   arquivo:<caminho>   grava num arquivo (testes)
 *
 * Segurança: só aceita pedidos de páginas do Zappy Core (Origin conferido) —
 * outro site aberto no mesmo computador não imprime nem abre a gaveta.
 *
 * Sem dependências: só o Node.js (o instalar.ps1 instala se faltar).
 */
import http from 'node:http';
import net from 'node:net';
import { execFile } from 'node:child_process';
import { promises as fs, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

export const VERSAO = '1.0.0';
export const PORTA = Number(process.env.ZAPPY_AGENTE_PORTA ?? 17890);
const ORIGENS_PADRAO = [
  'https://financas-tynirybcwq-rj.a.run.app',
  'https://financas-262049991504.southamerica-east1.run.app',
  'https://zappycore.com.br', 'https://www.zappycore.com.br', 'https://app.zappycore.com.br',
  'http://localhost:8080', 'http://localhost:8100', 'http://127.0.0.1:8080', 'http://127.0.0.1:8100',
];
const PASTA = process.env.ZAPPY_AGENTE_PASTA ?? join(process.env.APPDATA ?? process.env.HOME ?? tmpdir(), 'ZappyAgente');
const ARQ_CONFIG = join(PASTA, 'config.json');
const LIMITE = 1024 * 1024;
const GAVETA = Buffer.from([0x1b, 0x40, 0x1b, 0x70, 0, 25, 250]);

// ------------------------------------------------------------------ configuração

export function leConfig() {
  try { return JSON.parse(readFileSync(ARQ_CONFIG, 'utf8')); } catch { return {}; }
}
function gravaConfig(c) {
  mkdirSync(dirname(ARQ_CONFIG), { recursive: true });
  writeFileSync(ARQ_CONFIG, JSON.stringify(c, null, 2));
}
const origens = () => new Set([...ORIGENS_PADRAO, ...(leConfig().origens ?? []),
  ...String(process.env.ZAPPY_ORIGENS ?? '').split(',').map((s) => s.trim()).filter(Boolean)]);

/** Destino válido? (pura) */
export function destinoValido(d) {
  const s = String(d ?? '');
  return /^windows:.{1,200}$/.test(s) || /^rede:[A-Za-z0-9.-]{1,100}(:\d{1,5})?$/.test(s) || /^serial:COM\d{1,3}$/i.test(s) || /^arquivo:.{1,300}$/.test(s);
}

// ------------------------------------------------------------------ impressoras

const roda = (cmd, args, { tempo = 20000 } = {}) => new Promise((ok, falha) => {
  execFile(cmd, args, { timeout: tempo, windowsHide: true, maxBuffer: 1024 * 1024 }, (e, out, err) => (e ? falha(new Error(String(err || e.message).trim().slice(0, 300))) : ok(String(out))));
});
const powershell = (script) => roda('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]);

let cacheLista = { em: 0, nomes: [] };
let atualizando = null;
/** Relê as impressoras do Windows (o PowerShell leva 1–3 s). */
function atualizaLista() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  atualizando ??= powershell('Get-Printer | Select-Object -ExpandProperty Name')
    .then((out) => { cacheLista = { em: Date.now(), nomes: out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) }; })
    .catch(() => { cacheLista = { em: Date.now(), nomes: cacheLista.nomes }; })
    .finally(() => { atualizando = null; });
  return atualizando;
}
/**
 * As impressoras instaladas no Windows. Responde NA HORA com a lista guardada
 * (o PDV não pode esperar o PowerShell) e relê em segundo plano a cada 30 s;
 * só a primeira chamada, sem lista nenhuma, espera.
 */
export async function impressorasDoWindows() {
  if (process.platform !== 'win32') return [];
  if (!cacheLista.em) await atualizaLista();
  else if (Date.now() - cacheLista.em > 30000) atualizaLista();
  return cacheLista.nomes;
}

/**
 * Impressão RAW pelo spooler do Windows (winspool: OpenPrinter / WritePrinter),
 * sem driver gráfico no meio — os comandos ESC/POS chegam como estão.
 */
const RAW_PS = String.raw`
param([string]$Impressora, [string]$Arquivo)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class ZappyRaw {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true, CharSet=CharSet.Unicode)] public static extern int StartDocPrinter(IntPtr h, int l, DOCINFO di);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static void Envia(string impressora, byte[] dados) {
    IntPtr h; if (!OpenPrinter(impressora, out h, IntPtr.Zero)) throw new Exception("impressora nao encontrada: " + impressora);
    try {
      var di = new DOCINFO(); di.pDocName = "Zappy Core"; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("StartDocPrinter falhou");
      StartPagePrinter(h); int w; bool ok = WritePrinter(h, dados, dados.Length, out w); EndPagePrinter(h); EndDocPrinter(h);
      if (!ok || w != dados.Length) throw new Exception("WritePrinter falhou");
    } finally { ClosePrinter(h); }
  }
}
"@
[ZappyRaw]::Envia($Impressora, [System.IO.File]::ReadAllBytes($Arquivo))
`;

async function imprimeWindows(nome, dados) {
  const arq = join(tmpdir(), `zappy-${randomBytes(6).toString('hex')}.bin`);
  const ps = join(tmpdir(), 'zappy-raw.ps1');
  await fs.writeFile(arq, dados);
  await fs.writeFile(ps, RAW_PS, 'utf8');
  try {
    await roda('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps, '-Impressora', nome, '-Arquivo', arq]);
  } finally { fs.unlink(arq).catch(() => {}); }
}

function imprimeRede(alvo, dados) {
  const [host, porta] = alvo.split(':');
  return new Promise((ok, falha) => {
    const s = net.createConnection({ host, port: Number(porta || 9100) }, () => s.end(dados));
    s.setTimeout(8000, () => s.destroy(new Error('impressora de rede não respondeu')));
    s.on('error', falha);
    s.on('close', (erro) => (erro ? null : ok()));
  });
}

async function imprimeSerial(com, dados) {
  if (process.platform === 'win32') await roda('cmd.exe', ['/c', `mode ${com} BAUD=9600 PARITY=N DATA=8 STOP=1`]).catch(() => {});
  await fs.writeFile(process.platform === 'win32' ? `\\\\.\\${com}` : com, dados);
}

/** Manda os bytes para o destino configurado. */
export async function envia(destino, dados) {
  if (!destinoValido(destino)) throw new Error('impressora não configurada');
  const [tipo, ...resto] = destino.split(':');
  const alvo = resto.join(':');
  if (tipo === 'windows') return imprimeWindows(alvo, dados);
  if (tipo === 'rede') return imprimeRede(alvo, dados);
  if (tipo === 'serial') return imprimeSerial(alvo.toUpperCase(), dados);
  if (tipo === 'arquivo') return fs.appendFile(alvo, dados);
  throw new Error('tipo de impressora desconhecido');
}

// ------------------------------------------------------------------ o servidor local

async function corpo(req) {
  const partes = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > LIMITE) throw new Error('grande demais'); partes.push(c); }
  return partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
}

/** Uma fila simples: um trabalho por vez (dois cupons não se misturam na impressora). */
let fila = Promise.resolve();
const naFila = (fn) => { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; };

export function criaServidor() {
  return http.createServer(async (req, res) => {
    const origem = req.headers.origin ?? null;
    const permitida = !origem || origens().has(origem);
    const cab = {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin',
      ...(origem && permitida ? { 'access-control-allow-origin': origem, 'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600' } : {}),
    };
    const json = (s, j) => res.writeHead(s, cab).end(JSON.stringify(j));
    if (!permitida) { req.resume(); return json(403, { erro: 'origem não permitida' }); }
    if (req.method === 'OPTIONS') { res.writeHead(204, cab).end(); return; }
    const u = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && u.pathname === '/status') {
        const c = leConfig();
        return json(200, { zappy: true, versao: VERSAO, impressora: c.impressora ?? null, impressoras: await impressorasDoWindows() });
      }
      if (req.method !== 'POST') return json(404, { erro: 'rota não existe' });
      const b = await corpo(req);
      if (u.pathname === '/configurar') {
        if (!destinoValido(b.impressora)) return json(422, { erro: 'impressora inválida' });
        gravaConfig({ ...leConfig(), impressora: b.impressora });
        return json(200, { ok: true });
      }
      const destino = leConfig().impressora;
      if (u.pathname === '/imprimir') {
        const dados = Buffer.from(String(b.dados ?? ''), 'base64');
        if (!dados.length) return json(422, { erro: 'nada para imprimir' });
        await naFila(() => envia(destino, dados));
        return json(200, { ok: true, bytes: dados.length });
      }
      if (u.pathname === '/gaveta') {
        await naFila(() => envia(destino, GAVETA));
        return json(200, { ok: true });
      }
      return json(404, { erro: 'rota não existe' });
    } catch (e) {
      return json(500, { erro: e.message });
    }
  });
}

// rodando como programa (não importado pelos testes)
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  atualizaLista(); // já ao ligar: a primeira consulta do PDV sai na hora
  criaServidor().listen(PORTA, '127.0.0.1', () => console.log(`Zappy Agente ${VERSAO} — ouvindo em http://127.0.0.1:${PORTA} (impressora: ${leConfig().impressora ?? 'não escolhida'})`))
    .on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'O Zappy Agente já está rodando neste computador.' : e.message); process.exit(1); });
}
