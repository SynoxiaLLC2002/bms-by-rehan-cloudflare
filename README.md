# BMS by Rehan — Cloudflare edition

A content management system for fast content sites: block editor, SEO tools, menus, forms and a Claude connector. This edition runs entirely on Cloudflare: the admin and API on Workers, the database on D1, media on R2, and the public pages rendered by Astro and cached at the edge.

Version 2.0.2.

## What you need

- A Cloudflare account on the Workers Paid plan ($5 a month covers all your sites)
- Docker Desktop (the deploy script builds inside Docker)
- A Windows PC for `deploy.ps1`, or any machine with Docker for `deploy/deploy.sh`

## Put a site online

Follow **[START-HERE.txt](START-HERE.txt)**. In short:

```
powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Site my-site
powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Site my-site -Domain example.com
```

The script creates the database, media bucket and both Workers, then prints your admin address. It saves the site's secret keys in `sites/<site>.env` on your PC: keep that file private and never commit it.

## After the site is live: turn HTTP/3 and ECH off

Cloudflare switches on HTTP/3 (QUIC) for every new domain. It runs over UDP, and some routers, internet providers, VPNs, antivirus programs and office firewalls block or break UDP. Visitors behind them see `ERR_CONNECTION_RESET`, `ERR_QUIC_PROTOCOL_ERROR` or "This site can't be reached" while the site is actually up (it opens fine on phone data). HTTP/2 does not break that way, and the speed difference is small.

Save the Zone ID and the "BMS Speed" API token in **Admin → Speed → Cloudflare** (the page shows how, with a video). BMS then switches HTTP/3 off and checks once a day that it stays off; the **HTTP/3 (QUIC)** switch on that page shows the state. Without a token, switch it off by hand: Cloudflare dashboard → the domain → Speed → Optimization → Protocol Optimization → HTTP/3 (with QUIC) → off. START-HERE.txt, Part 3 step 4, has the details.

Do the same for **Encrypted Client Hello (ECH)**, the next switch on that page. With ECH on, Chrome connects with the name `cloudflare-ech.com`, and some internet providers reset it: `ERR_CONNECTION_RESET` in Chrome only, even with HTTP/3 off, while the site opens with a VPN. Cloudflare's dashboard has no switch for ECH; BMS turns it off through the API and keeps it off.

## Updating a site

Pull the new version and run the same command again with the same `-Site`.

## License

All rights reserved. You may read this code; using, copying or redistributing it needs written permission from the author.
