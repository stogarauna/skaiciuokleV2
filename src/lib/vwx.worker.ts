import { readVwxScene } from './vwx-scene';

self.onmessage = async ({data}: MessageEvent<{file:File;readPanelRecords:boolean;readRigRecords:boolean}>) => {
 try {
  const {file,readPanelRecords,readRigRecords}=data;
  const scene = await readVwxScene(file, percent => self.postMessage({type:'progress',percent}),{readPanelRecords,readRigRecords});
  self.postMessage({type:'done',scene});
 } catch(error) {
  self.postMessage({type:'error',message:error instanceof Error ? error.message : 'Nepavyko nuskaityti VWX failo.'});
 }
};
