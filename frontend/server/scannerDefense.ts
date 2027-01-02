import type { IncomingHttpHeaders } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { resolveHttpClientIp } from './clientIp.ts';

export interface ScannerTrapOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  maxConcurrentTarpits?: number;
  maxHitsPerWindow?: number;
  windowMs?: number;
  maxTrackedIps?: number;
}

interface IpHitRecord {
  hits: number;
  resetAt: number;
}

const SAFE_APP_PREFIXES = [
  '/api/',
  '/anva-fonts/',
  '/socket.io/',
  '/assets/',
  '/sprites/',
  '/audio/',
  '/pro-studio-assets/',
  '/pose-studio/',
];

const SCANNER_EXTENSION_RE =
  /\.(?:php\d?|phtml|phar|aspx?|ashx|asmx|axd|jspa?|jspx|cgi|pl|bak|old|orig|save|swp|sql|sqlite|db|ini|conf|cfg|log|yml|yaml|toml|sh|bat|ps1|zip|tar|gz|rar|7z)$/i;

const SCANNER_PATH_RE =
  /^\/(?:\.env(?:\.[^/]*)?|\.git(?:\/|$)|\.svn(?:\/|$)|\.hg(?:\/|$)|\.htaccess|\.htpasswd|\.ds_store|wp-admin(?:\/|$)|wp-login(?:\.php)?|wp-content(?:\/|$)|wp-includes(?:\/|$)|wp-json(?:\/|$)|xmlrpc(?:\.php)?|phpmyadmin(?:\/|$)|pma(?:\/|$)|myadmin(?:\/|$)|adminer(?:\/|$)|vendor\/phpunit(?:\/|$)|cgi-bin(?:\/|$)|boaform(?:\/|$)|actuator(?:\/|$)|server-status(?:\/|$)|server-info(?:\/|$)|owa(?:\/|$)|ecp(?:\/|$)|autodiscover(?:\/|$)|manager\/html(?:\/|$)|solr(?:\/|$)|hudson(?:\/|$)|jenkins(?:\/|$)|telescope(?:\/|$)|_profiler(?:\/|$)|debug\/default(?:\/|$)|console(?:\/|$)|shell(?:\/|$)|eval-stdin)/i;

const ASP_PROBE_RE = /\.(?:aspx?|ashx|asmx|axd)$|^\/(?:owa|ecp|autodiscover)(?:\/|$)/i;
const PHP_LOGIN_PROBE_RE =
  /^\/(?:wp-login(?:\.php)?|wp-admin(?:\/|$)|phpmyadmin(?:\/|$)|pma(?:\/|$)|adminer(?:\/|$))/i;

const CLI_AND_SCANNER_UA_RE =
  /(?:^|[\s/])(?:curl|wget|python-requests|python-urllib|python-httpx|httpx|aiohttp|go-http-client|libwww-perl|scrapy|sqlmap|nikto|nmap|masscan|nuclei|ffuf|gobuster|dirbuster|feroxbuster|wpscan|burp|zgrab|hydra|postmanruntime|insomnia|httpie|aria2|lwp-trivial|mechanize)(?:$|[\s/0-9._-])/i;

const SCRIPT_RUNTIME_UA_RE = /^(?:node|undici|node-fetch|axios|got|superagent|node-xmlhttprequest)\b/i;

function readHeaderValue(headers: IncomingHttpHeaders, name: string): string {
  const raw = headers[name];
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return typeof raw === 'string' ? raw.trim() : '';
}

export interface BotCheckResult {
  blocked: boolean;
  reason?: 'cf_worker_proxy' | 'cli_user_agent' | 'missing_browser_headers';
}

/**
 * Evaluates incoming HTTP/WebSocket headers to block automated CLI scripts (`curl`, `python-requests`,
 * pentest scanners) and Cloudflare Worker reverse-proxy abuse (`cf-worker` header).
 * On internet traffic arriving via Cloudflare Tunnel (`cf-connecting-ip` present), also enforces
 * standard browser User-Agent and origin/fetch-site context on mutating API requests.
 */
export function evaluateAutomatedClientHeaders(
  headers: IncomingHttpHeaders,
  options: { method?: string; path?: string; isSocketHandshake?: boolean } = {}
): BotCheckResult {
  const cfWorker = readHeaderValue(headers, 'cf-worker');
  if (cfWorker) {
    return { blocked: true, reason: 'cf_worker_proxy' };
  }

  const ua = readHeaderValue(headers, 'user-agent');
  const viaCloudflare = Boolean(readHeaderValue(headers, 'cf-connecting-ip'));
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = method === 'POST' || method === 'PUT' || method === 'DELETE' || method === 'PATCH';

  if (ua && CLI_AND_SCANNER_UA_RE.test(ua)) {
    return { blocked: true, reason: 'cli_user_agent' };
  }

  if (viaCloudflare) {
    if (!ua || SCRIPT_RUNTIME_UA_RE.test(ua) || !/mozilla\/5\.0/i.test(ua)) {
      return { blocked: true, reason: 'cli_user_agent' };
    }
    if (!options.isSocketHandshake && isMutating) {
      const hasBrowserContext = Boolean(
        readHeaderValue(headers, 'origin') ||
          readHeaderValue(headers, 'referer') ||
          readHeaderValue(headers, 'sec-fetch-site')
      );
      if (!hasBrowserContext) {
        return { blocked: true, reason: 'missing_browser_headers' };
      }
    }
  } else if (!ua && isMutating && !options.isSocketHandshake) {
    return { blocked: true, reason: 'cli_user_agent' };
  }

  return { blocked: false };
}

/**
 * Protects `/api/*` endpoints (excluding `/api/health`) against CLI/script automation and
 * Cloudflare Worker reverse-proxy traffic while preserving normal browser traffic.
 */
export function createApiBotGuardMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const cleanPath = (req.path || '').toLowerCase();
    if (cleanPath === '/health' || req.method === 'OPTIONS') {
      next();
      return;
    }

    const check = evaluateAutomatedClientHeaders(req.headers, {
      method: req.method,
      path: cleanPath,
    });
    if (check.blocked) {
      const clientIp = resolveHttpClientIp(req);
      const uaSample = readHeaderValue(req.headers, 'user-agent').slice(0, 64) || '(empty)';
      console.warn(
        `[security] blocked API request (${check.reason}) ip=${clientIp} ${req.method} /api${cleanPath} ua="${uaSample}"`
      );
      res.status(403).json({ error: 'Yêu cầu không được phép.' });
      return;
    }
    next();
  };
}

export function isScannerProbePath(rawPath: string): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  const pathname = rawPath.split('?')[0].trim();
  if (!pathname || pathname === '/' || pathname === '/index.html') return false;

  const lower = pathname.toLowerCase();
  for (const prefix of SAFE_APP_PREFIXES) {
    if (lower.startsWith(prefix)) return false;
  }

  return SCANNER_EXTENSION_RE.test(lower) || SCANNER_PATH_RE.test(lower);
}

/**
 * Standard defensive HTTP response headers + technology fingerprint obfuscation
 * (replaces Express's default header with a benign decoy so automated scanners misclassify the stack).
 */
export function createSecurityHeadersMiddleware() {
  const decoyPoweredBy = (process.env.ANVA_DECOY_POWERED_BY || 'PHP/8.2.18').trim();
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
    if (decoyPoweredBy) {
      res.setHeader('X-Powered-By', decoyPoweredBy);
    }
    next();
  };
}

/**
 * DoS-safe defensive scanner tarpit & decoy trap:
 * - Intercepts common exploit/scanner probe paths (never touching real app/API/asset routes).
 * - Delays offending bot requests briefly with a strict concurrency cap so legitimate traffic
 *   and Node.js event-loop/socket resources can never be starved.
 * - Escalates repeated probes from the same IP to immediate HTTP 429 rate limiting.
 */
export function createScannerTrapMiddleware(options: ScannerTrapOptions = {}) {
  const minDelayMs = Math.max(0, options.minDelayMs ?? 1200);
  const maxDelayMs = Math.max(minDelayMs, options.maxDelayMs ?? 3200);
  const maxConcurrentTarpits = Math.max(1, options.maxConcurrentTarpits ?? 24);
  const maxHitsPerWindow = Math.max(1, options.maxHitsPerWindow ?? 10);
  const windowMs = Math.max(1000, options.windowMs ?? 10 * 60 * 1000);
  const maxTrackedIps = Math.max(50, options.maxTrackedIps ?? 2000);

  let activeTarpits = 0;
  const ipHits = new Map<string, IpHitRecord>();

  const recordHit = (ip: string, now: number): number => {
    const existing = ipHits.get(ip);
    if (!existing || existing.resetAt <= now) {
      if (ipHits.size >= maxTrackedIps) {
        const oldestKey = ipHits.keys().next().value;
        if (oldestKey) ipHits.delete(oldestKey);
      }
      ipHits.set(ip, { hits: 1, resetAt: now + windowMs });
      return 1;
    }
    existing.hits += 1;
    return existing.hits;
  };

  const sendDecoyResponse = (req: Request, res: Response) => {
    if (res.headersSent || res.writableEnded) return;
    const lowerPath = (req.path || '').toLowerCase();
    res.setHeader('Cache-Control', 'no-store');

    if (ASP_PROBE_RE.test(lowerPath)) {
      res.setHeader('X-Powered-By', 'ASP.NET');
      res.setHeader('X-AspNet-Version', '4.0.30319');
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          '<!DOCTYPE html><html><head><title>404 - File or directory not found.</title></head>' +
            '<body><h1>Server Error</h1><h2>404 - File or directory not found.</h2>' +
            '<p>The resource you are looking for might have been removed, had its name changed, or is temporarily unavailable.</p></body></html>'
        );
      return;
    }

    res.setHeader('X-Powered-By', 'PHP/8.2.18');
    if (PHP_LOGIN_PROBE_RE.test(lowerPath)) {
      res
        .status(403)
        .type('text/html; charset=utf-8')
        .send(
          '<!DOCTYPE html><html><head><title>403 Forbidden</title></head>' +
            '<body><h1>Forbidden</h1><p>You don\'t have permission to access this resource.</p></body></html>'
        );
      return;
    }

    res
      .status(404)
      .type('text/html; charset=utf-8')
      .send(
        '<!DOCTYPE html><html><head><title>404 Not Found</title></head>' +
          '<body><h1>Not Found</h1><p>The requested URL was not found on this server.</p></body></html>'
      );
  };

  return (req: Request, res: Response, next: NextFunction) => {
    if (!isScannerProbePath(req.path || req.originalUrl || '')) {
      next();
      return;
    }

    const clientIp = resolveHttpClientIp(req);
    const hits = recordHit(clientIp, Date.now());

    // Protect server resources: once an IP floods trap paths or tarpit slots are full, fail fast with 429
    if (hits > maxHitsPerWindow || activeTarpits >= maxConcurrentTarpits) {
      res.setHeader('Retry-After', '300');
      res.setHeader('Cache-Control', 'no-store');
      res.status(429).type('text/plain; charset=utf-8').send('Too Many Requests');
      return;
    }

    const delayMs =
      maxDelayMs > minDelayMs
        ? minDelayMs + Math.floor(Math.random() * (maxDelayMs - minDelayMs + 1))
        : minDelayMs;

    if (delayMs <= 0) {
      sendDecoyResponse(req, res);
      return;
    }

    activeTarpits += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      activeTarpits = Math.max(0, activeTarpits - 1);
    };

    const timer = setTimeout(() => {
      release();
      sendDecoyResponse(req, res);
    }, delayMs);
    timer.unref?.();

    res.once('close', () => {
      clearTimeout(timer);
      release();
    });
  };
}
