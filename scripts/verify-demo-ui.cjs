// Full UI regression against the isolated local demo. Never targets a public API.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require(path.join(process.env.CODEX_ARTIFACT_NODE_MODULES, 'playwright'));
const base = process.env.UI_BASE_URL || 'http://localhost:5173';
const api = process.env.UI_API_URL || 'http://127.0.0.1:5001/api';
for (const url of [base, api]) assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'Only local demo targets are allowed');
async function main() {
  const output = path.resolve('.build/ui-verification'); await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [], stamp = Date.now(), title = `Kiểm thử UI BV Quận 4 ${stamp}`;
  const donorName = `Người hiến kiểm thử UI ${stamp}`, donorEmail = `ui-${stamp}@example.com`;
  const contexts = [];
  async function pageFor() {
    const context = await browser.newContext({ viewport: {width:1366,height:920}, reducedMotion:'reduce' }); contexts.push(context);
    const page = await context.newPage(); page.on('pageerror',e=>errors.push(e.message)); return page;
  }
  async function login(page,email,password) {
    await page.goto(`${base}/login`); await page.locator('[name=email]').fill(email); await page.locator('[name=password]').fill(password);
    await Promise.all([page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST'),page.locator('button[type=submit]').click()]);
    await page.waitForURL(url=>!url.pathname.includes('/login'));
  }
  async function read(pathname,token) {const r=await fetch(`${api}${pathname}`,{headers:{Authorization:`Bearer ${token}`}});assert.equal(r.status,200);return r.json();}
  try {
    const admin = await pageFor(); await login(admin,'admin@blooddonation.vn','Admin@123456');
    const adminToken = await admin.evaluate(()=>localStorage.getItem('token'));
    await admin.goto(`${base}/admin/events/new`);
    assert.equal(await admin.locator('[name=organizer]').inputValue(),'Bệnh viện Quận 4');
    assert.equal(await admin.locator('[name=organizer]').getAttribute('readonly')!==null,true);
    for(const [name,value] of Object.entries({title,description:'Đợt hiến máu dữ liệu giả lập phục vụ kiểm thử giao diện.',location:'Bệnh viện Quận 4',addressDetails:'Điểm tiếp nhận thử nghiệm Quận 4',maxParticipants:'10',targetBloodUnits:'10',contactPhone:'0900000000'})) await admin.locator(`form [name=${name}]`).fill(value);
    const localDate = d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    await admin.locator('[name=startDate]').fill(localDate(new Date(Date.now()-3600000)));
    await admin.locator('[name=endDate]').fill(localDate(new Date(Date.now()+86400000)));
    await admin.locator('[name=statusSelection]').selectOption('open');
    const [eventResponse] = await Promise.all([admin.waitForResponse(r=>r.url().endsWith('/events')&&r.request().method()==='POST'),admin.locator('button[type=submit]').click()]);
    const eventPayload=await eventResponse.json(); assert.equal(eventResponse.status(),201,JSON.stringify(eventPayload)); const eventId=eventPayload.data._id;
    console.log('PASS UI: admin creates a fixed-hospital event.');
    const donor = await pageFor(); await donor.goto(`${base}/register`);
    for(const [name,value] of Object.entries({fullName:donorName,email:donorEmail,phone:'0912345678',dateOfBirth:'1995-01-01',password:'TestUI@123456',confirmPassword:'TestUI@123456'})) await donor.locator(`[name=${name}]`).fill(value);
    await donor.locator('[name=bloodType]').selectOption('O+');
    const [userResponse]=await Promise.all([donor.waitForResponse(r=>r.url().endsWith('/auth/register')&&r.request().method()==='POST'),donor.locator('button[type=submit]').click()]); assert.equal(userResponse.status(),201);
    await donor.waitForURL(`${base}/`);
    const donorToken=await donor.evaluate(()=>localStorage.getItem('token'));
    await donor.goto(`${base}/register-donation/${eventId}`);
    await donor.locator('[name=identityCardNumber]').fill('001095999999');
    await donor.locator('[name=preferredTimeSlot]').first().check({force:true});
    await donor.getByRole('button',{name:'Tiếp Theo: Khảo Sát Sức Khỏe'}).click();
    await donor.locator('[name=weight]').fill('55');
    await donor.getByRole('button',{name:'Tiếp Theo: Xem Lại & Xác Nhận'}).click();
    await donor.locator('[name=agreeTerms]').check();
    const [regResponse]=await Promise.all([donor.waitForResponse(r=>r.url().endsWith('/registrations')&&r.request().method()==='POST'),donor.getByRole('button',{name:'Xác Nhận Đăng Ký & Nhận Mã QR'}).click()]);
    const regPayload=await regResponse.json();assert.equal(regResponse.status(),201,JSON.stringify(regPayload)); const registration=regPayload.data.registration;
    await donor.screenshot({path:path.join(output,'donor-qr.png')}); console.log('PASS UI: donor signs up, submits health form and receives QR.');
    const staff=await pageFor(); await login(staff,'staff@blooddonation.vn','Staff@123456');
    await staff.goto(`${base}/staff/checkin?eventId=${eventId}`); await staff.getByRole('button',{name:'Nhập Mã',exact:true}).click();
    await staff.getByPlaceholder('vd: BD-2026-A1B2C3').fill(registration.qrCode.code);
    await staff.getByRole('button',{name:'Tra cứu người đăng ký',exact:true}).click();
    await staff.getByRole('button',{name:'Xác nhận có mặt',exact:true}).click();
    await staff.getByText('Đã xác nhận có mặt. Chưa ghi nhận hiến máu.',{exact:false}).first().waitFor();
    await staff.goto(`${base}/staff/registrations?eventId=${eventId}`); await staff.getByRole('button',{name:'Ghi nhận máu',exact:true}).first().click();
    await staff.getByLabel('Kết luận').selectOption('eligible');
    await staff.getByLabel('Ghi chú khám',{exact:true}).fill('Khám trực tiếp: đủ điều kiện (dữ liệu kiểm thử).');
    await staff.getByRole('button',{name:'Lưu kết luận khám',exact:true}).click();
    await staff.locator('#donation-volume').waitFor(); assert.equal(await staff.locator('#donation-volume').inputValue(),'');
    assert.equal(await staff.getByRole('button',{name:'O+',exact:true}).getAttribute('aria-pressed'),'false','Self-reported blood group must not be preselected as confirmed');
    await staff.locator('#donation-volume').fill('350'); await staff.getByRole('button',{name:'A+',exact:true}).click();
    await staff.getByRole('button',{name:'Xác nhận đã hiến máu',exact:true}).click();
    await staff.getByRole('button',{name:'Lưu kết quả hiến máu',exact:true}).waitFor();
    await staff.screenshot({path:path.join(output,'staff-result.png')});
    const mine=await read('/registrations/my',donorToken),result=mine.data.find(r=>r._id===registration._id);
    assert.equal(result.donationVolume,350);assert.equal(result.confirmedBloodType,'A+');assert.equal(result.donationStatus,'donated');
    const report=await read(`/reports/event/${eventId}`,adminToken);assert.equal(report.data.totalVolumeMl,350);
    await donor.goto(`${base}/my-registrations`);await donor.getByText('350 ml',{exact:false}).first().waitFor();
    await admin.goto(`${base}/admin/reports?eventId=${eventId}`);await admin.getByRole('heading',{level:1}).waitFor();
    await admin.screenshot({path:path.join(output,'admin-report.png')});
    assert.deepEqual(errors,[]);console.log('PASS UI: staff receives, screens and records actual volume/group; donor history and admin report agree; no page errors.');
  } catch(e) {for(let i=0;i<contexts.length;i++)for(const page of contexts[i].pages())await page.screenshot({path:path.join(output,`failure-${i}.png`)}).catch(()=>{});throw e;}
  finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
