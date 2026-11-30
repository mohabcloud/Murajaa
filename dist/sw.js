/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "quran_complete_data.json",
    "revision": "0a47fa6ad3adbb51937feabb1b95abf2"
  }, {
    "url": "mushaf_lines.json",
    "revision": "7aa0f7dff441356fd763db27a4b719a4"
  }, {
    "url": "index.html",
    "revision": "dec2cf5efd7658671eb306f8780cb951"
  }, {
    "url": "fonts/qpc-hafs.woff2",
    "revision": "6dbf42fc4a600d659bb7e929f359287e"
  }, {
    "url": "assets/workbox-window.prod.es5-BBnX5xw4.js",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-700-normal-CV3bxpHe.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-700-normal-BypgxfGb.woff2",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-500-normal-DU9v6xgj.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-500-normal-CoYeBiSI.woff2",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-400-normal-BdYcZznU.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-latin-400-normal-BVNSOH3d.woff2",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-700-normal-D2-eand5.woff2",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-700-normal-9L7Zusdl.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-500-normal-CbVEaYEW.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-500-normal-BZ8ojJNu.woff2",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-400-normal-DCQxawbB.woff",
    "revision": null
  }, {
    "url": "assets/tajawal-arabic-400-normal-CyCXRvzh.woff2",
    "revision": null
  }, {
    "url": "assets/splash-icon.png",
    "revision": null
  }, {
    "url": "assets/shadow.png",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-latin-700-normal-DlPsnywI.woff",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-latin-700-normal-BRBC5bke.woff2",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-latin-400-normal-X_aqx3In.woff2",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-latin-400-normal-CsdVinyq.woff",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-arabic-700-normal-DEvK5XHH.woff",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-arabic-700-normal-BgseUfDr.woff2",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-arabic-400-normal-Dnt-6_KJ.woff",
    "revision": null
  }, {
    "url": "assets/scheherazade-new-arabic-400-normal-BQFftFrr.woff2",
    "revision": null
  }, {
    "url": "assets/quranicon.png",
    "revision": null
  }, {
    "url": "assets/quranicon-maskable.png",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-700-normal-D40a2DlB.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-700-normal-Ct3Gyvbr.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-600-normal-Ch3HzCxt.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-600-normal-BLWpRi3R.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-500-normal-DHLLsnZT.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-500-normal-BxLqRJGm.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-400-normal-BbP0vlM-.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-symbols-400-normal-BJzmBRSy.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-700-normal-DhwRdyuq.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-700-normal-C3IT52xG.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-600-normal-C2PaYQVA.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-600-normal-BQnKH7M_.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-500-normal-D2rXSvcI.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-500-normal-CPBZimiT.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-400-normal-BxrVu-ji.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-math-400-normal-BiWGKoY7.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-700-normal-wF0ZdkCd.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-700-normal-DX5dIs2j.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-600-normal-Be-B9uOG.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-600-normal-6_GPoF44.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-500-normal-CpD3jfIL.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-500-normal-BAH5x22p.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-400-normal-D4Wl3hq7.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-ext-400-normal-CW3XQ4Yj.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-700-normal-DST6Nu2E.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-700-normal-D41hNJFR.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-600-normal-D8ZQ8Cfs.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-600-normal-BUFr-ZM9.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-500-normal-GCsE6TXV.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-500-normal-8boVNgww.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-400-normal-lr8cikIT.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-latin-400-normal-CjsIS08k.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-700-normal-DXnsSW3z.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-700-normal-3CqrwsiZ.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-600-normal-JPxwL-XU.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-600-normal-JLzruTOp.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-500-normal-DPISWLls.woff2",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-500-normal-CoaTbVwZ.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-400-normal-hsqIUL9Q.woff",
    "revision": null
  }, {
    "url": "assets/noto-sans-arabic-arabic-400-normal-AAMxebZb.woff2",
    "revision": null
  }, {
    "url": "assets/main-Dw8HPUUW.js",
    "revision": null
  }, {
    "url": "assets/main-C8mXEd0_.css",
    "revision": null
  }, {
    "url": "assets/favicon.png",
    "revision": null
  }, {
    "url": "assets/adaptive-icon.png",
    "revision": null
  }, {
    "url": "assets/quranicon-maskable.png",
    "revision": "2cf04f51bcf0bacd363f5c4095307902"
  }, {
    "url": "assets/quranicon.png",
    "revision": "5548152d01941d565573bae9c804c4fb"
  }, {
    "url": "assets/shadow.png",
    "revision": "61d2b8a697938d640b97e201762d6dd9"
  }, {
    "url": "manifest.webmanifest",
    "revision": "67889f1bdfed4b087d964eddb366fafe"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/__\//]
  }));
  self.__WB_DISABLE_DEV_LOGS = true;

}));
