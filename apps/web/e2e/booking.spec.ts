import { test,expect } from "@playwright/test";

test.use({trace:"off",video:"off",screenshot:"off"});
test("@smoke request, confirm and reschedule a visit",async({page,browser})=>{
  test.skip(!process.env.BOOKING_JOB || process.env.SINKUR_VISIT_PREVIEW!=="1","Synthetic booking fixture only");
  await page.goto("/calendar");
  await page.getByText("Visit invitations · Local preview").click();
  await page.getByRole("button",{name:"Create invitation"}).click();
  const link=await page.getByLabel(/Copy this link/).inputValue();
  const phone=await browser.newPage({viewport:{width:375,height:780},isMobile:true,hasTouch:true,acceptDownloads:true});
  try {
    await phone.goto(link);
    const fill=async(values:Record<string,string>)=>{
      for (const [name,value] of Object.entries(values)) await phone.locator('[name="'+name+'"]').fill(value);
    };
    await fill({name:"Demo Home",email:"home@example.test",phone:"555-0100",street:"1 Demo St",city:"Sample",region:"NY",postalCode:"12345",
      description:"Paint the kitchen",date:"2041-02-01",start:"10:00",end:"12:00"});
    await phone.locator("select").selectOption("Painting");
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await phone.getByText("Send request").click();
    await expect(phone.getByRole("heading")).toHaveText("Request received");
    await page.reload();
    const queue=page.getByRole("region",{name:"Booking requests"});
    await queue.locator("summary").click();
    await queue.locator('[name="jobId"]').selectOption(process.env.BOOKING_JOB!);
    await queue.locator('[name="tech"]').first().check();
    await queue.locator('[name="verified"]').check();
    await queue.getByText("Confirm visit").click();
    await queue.getByText("Preview email").click();
    await expect(queue.getByText(/Pending delivery/)).toBeVisible();
    await queue.locator('[name="callback"]').check();
    await queue.getByText("Create visit link").click();
    const confirmed=await queue.getByLabel("Confirmed visit link").inputValue();
    await phone.goto("about:blank");
    await phone.goto(confirmed);
    await expect(phone.getByRole("heading")).toHaveText("Visit confirmed");
    const download=phone.waitForEvent("download");
    await phone.getByText("Add to calendar").click();
    expect((await download).suggestedFilename()).toBe("visit.ics");
    await fill({date:"2041-02-03",start:"13:00",end:"14:00"});
    await phone.getByText("Request a change").click();
    await expect(phone.getByRole("heading")).toHaveText("Change requested");
    await page.reload();
    await queue.locator("summary").click();
    await queue.locator('[name="verified"]').check();
    await queue.getByText("Accept change").click();
    await expect(queue.locator("summary")).toContainText("confirmed");
    await phone.goto("about:blank");
    await phone.goto(confirmed);
    await expect(phone.getByRole("heading")).toHaveText("Invitation unavailable");
    await queue.locator('[name="reason"]').fill("End of demo");
    await queue.getByText("Cancel visit and release crew").click();
    await expect(queue.locator("summary")).toContainText("canceled");
  } finally {await phone.close();}
});
