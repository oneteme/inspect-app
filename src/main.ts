import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { app, environment } from './environments/environment';
import { Application } from './app/model/conf.model';
import { applyPaletteCssVariables } from './app/shared/palette';

if (environment.production) {
  enableProdMode();
}

applyPaletteCssVariables();

const HOST_PATTERN = /https?:\/\/[\w\-.]+(:\d{2,5})?\/?/;
const PERIOD_PATTERN = /LAST_(\d+)(_\d+)?/;
const ENV_PATTERN = /[\w-]/;

function loadConfig(){
  return fetch('assets/environment.remote.json')
  .then(res => res.json())
  .then((resp: Application) =>{
      matchRegex(resp.host, "host", HOST_PATTERN,) || delete resp.host;
      matchRegex(resp.defaultNamespace, "defaultEnv",ENV_PATTERN) || delete resp.defaultNamespace;
      matchRegex(resp.gridViewPeriod, "gridViewPeriod", PERIOD_PATTERN) || delete resp.gridViewPeriod;
      matchRegex(resp.kpiViewPeriod, "kpiViewPeriod", PERIOD_PATTERN) || delete resp.kpiViewPeriod;
      return resp;
    })
  .catch((err)=> {
    console.warn(`Error while loading config`);
    return {};
  })
  
}


 function matchRegex(v: string,  name: string, pattern: RegExp) {
  if(v && pattern.exec(v)){
     return true;
  } else if (v !== undefined) {
    console.warn(`bad value ${name}=${v}, pattern=${pattern}. Default value will be used: ${app[name]}`);
  }
  return false;
}



  void loadConfig()
  .then((resp)=>{
    Object.assign(app,resp);
    console.info(`Loaded config: ${JSON.stringify(app)}`)
    platformBrowserDynamic().bootstrapModule(AppModule).catch(err => console.error(err)) 
  });
