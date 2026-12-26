# Start the server on port 3998, then: python3 tests/e2e/remote.py (needs playwright and reportlab)
from playwright.sync_api import sync_playwright, expect
from reportlab.pdfgen import canvas
c=canvas.Canvas('/tmp/3.pdf')
for i in range(3): c.drawString(100,700,f'Slide {i+1}'); c.showPage()
c.save()
with sync_playwright() as p:
    b=p.chromium.launch(); d=b.new_page(); errs=[]; d.on('pageerror',lambda e:errs.append(str(e)))
    d.goto('http://localhost:3998'); d.set_input_files('#pick','/tmp/3.pdf'); d.click('text=Open 3.pdf')
    expect(d.locator('#total')).to_have_text('/ 3')
    d.click('[data-a=phone]'); d.wait_for_selector('#qr svg')
    m=b.new_page(viewport={'width':390,'height':800}); m.on('pageerror',lambda e:errs.append(str(e)))
    m.goto(d.get_attribute('#link','href')); d.wait_for_timeout(1500)
    m.click('[data-c=next]'); expect(d.locator('#num')).to_have_value('2'); expect(d.locator('#peer')).to_have_text('Phone connected')
    m.wait_for_selector('text=Slide 2 of 3')
    m.check('#pen'); r=m.locator('#pad').bounding_box(); m.mouse.move(r['x']+50,r['y']+50); m.mouse.down(); m.mouse.move(r['x']+200,r['y']+200,steps=8); m.mouse.up(); d.wait_for_timeout(500)
    assert d.evaluate("[...ink.getContext('2d').getImageData(0,0,ink.width,ink.height).data].some(v=>v)")
    assert not errs, errs
    print('phone remote e2e ok')
