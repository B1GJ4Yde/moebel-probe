import {chromium} from 'playwright';
export const launch=()=>chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
export const URL_='http://localhost:8123/index.html?test';
export const ok=(n,c,x='')=>console.log(c?'PASS':'FAIL',n,x);
