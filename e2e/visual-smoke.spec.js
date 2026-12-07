import {test,expect} from '@playwright/test';
test('landing and registration screens load and remain usable on desktop and mobile',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/good ideas/i})).toBeVisible();
  await page.getByRole('link',{name:/get started/i}).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading',{name:/create your account/i})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('heading',{name:/create your account/i})).toBeVisible();
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth',390);
});
