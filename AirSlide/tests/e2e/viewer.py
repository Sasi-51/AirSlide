from playwright.sync_api import sync_playwright, expect
from reportlab.pdfgen import canvas
c=canvas.Canvas('/tmp/3.pdf')
for i in range(3): c.drawString(100,700,f'Slide {i+1}'); c.showPage()
c.save()
with sync_playwright() as p:
    pg=p.chromium.launch().new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:3998'); pg.set_input_files('#pick','/tmp/3.pdf')
    pg.click('text=Save offline'); pg.wait_for_selector('text=Saved for offline')
    pg.click('text=Open 3.pdf'); expect(pg.locator('#total')).to_have_text('/ 3')
    pg.click('[data-a=next]'); expect(pg.locator('#num')).to_have_value('2'); print('page', pg.input_value('#num'))
    pg.select_option('#tool','pen'); pg.wait_for_timeout(800); b=pg.locator('#ink').bounding_box()
    pg.mouse.move(b['x']+20,b['y']+20); pg.mouse.down(); pg.mouse.move(b['x']+90,b['y']+90,steps=5); pg.mouse.up()
    drawn="[...document.querySelector('#ink').getContext('2d').getImageData(0,0,ink.width,ink.height).data].some(v=>v)"
    print('drawn', pg.evaluate(drawn)); pg.click('[data-a=undo]'); print('after undo', pg.evaluate(drawn))
    pg.click('[data-a=grid]'); pg.click('#thumbs [data-page="3"]'); expect(pg.locator('#num')).to_have_value('3'); expect(pg.locator('#loader')).to_be_hidden(); print('overview ok')
    pg.click('[data-a=width]'); pg.click('[data-a=clearall]')
    e=pg; e.goto('http://localhost:3998/missing'); expect(e.locator('#title')).to_have_text('Not found'); e.goto('http://localhost:3998/error.html#expired'); expect(e.locator('#title')).to_have_text('Document expired'); pg.goto('http://localhost:3998/'); print('error pages ok')
    pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.context.set_offline(True); pg.reload()
    pg.click('text=Open 3.pdf'); expect(pg.locator('#total')).to_have_text('/ 3'); print('offline open ok')
    print('errors', errs)
