# The hand-tracking WebAssembly must load under the security policy (server on port 3998)
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    g=p.chromium.launch().new_page(); v=[]; g.on('console',lambda m: 'Content Security Policy' in m.text and v.append(m.text))
    g.goto('http://localhost:3998')
    r=g.evaluate("""async()=>{const {HandLandmarker,FilesetResolver}=await import('/mp/vision_bundle.mjs');
      try{await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks('/mp/wasm'),{baseOptions:{modelAssetBuffer:new Uint8Array(16)}});return 'created'}catch(e){return String(e).slice(0,160)}}""")
    print(r); print('csp violations', v)
