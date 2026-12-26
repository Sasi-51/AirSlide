# Server on port 3998. Speech recognition is SIMULATED here; no microphone or hand is involved.
from playwright.sync_api import sync_playwright, expect
from reportlab.pdfgen import canvas
c=canvas.Canvas('/tmp/3.pdf')
for i in range(3): c.drawString(100,700,f'Slide {i+1}'); c.showPage()
c.save()
with sync_playwright() as p:
    g=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']).new_page(); errs=[]; g.on('pageerror',lambda e:errs.append(str(e)))
    g.add_init_script("window.SpeechRecognition = class { constructor(){window.mic=this} start(){} stop(){} }")
    g.route('**/hand_landmarker.task', lambda r: r.abort())
    g.goto('http://localhost:3998'); g.set_input_files('#pick','/tmp/3.pdf'); g.click('text=Open 3.pdf'); expect(g.locator('#total')).to_have_text('/ 3')
    g.click('[data-a=voice]'); g.evaluate("mic.onresult({results:[[{transcript:'next slide'}]]})"); expect(g.locator('#num')).to_have_value('2')
    g.evaluate("mic.onerror({error:'not-allowed'})"); expect(g.locator('#voicestate')).to_have_text('Microphone permission denied.')
    g.click('[data-a=calibrate]'); expect(g.locator('#state')).to_have_text('Camera or hand tracking could not start.', timeout=20000)
    g.select_option('#s-hand','left'); g.select_option('#g-two','black'); g.reload(); g.click('text=Open 3.pdf'); g.click('[data-a=calibrate]')
    expect(g.locator('#s-hand')).to_have_value('left'); expect(g.locator('#g-two')).to_have_value('black')
    g.click('#restore'); expect(g.locator('#s-hand')).to_have_value('right')
    assert not errs, errs; print('settings and simulated voice ok')
