import { readVwxScene } from './vwx-scene';

self.onmessage = async ({data}: MessageEvent<{file:File;readPanelRecords:boolean;readRigRecords:boolean;readRoofRecords:boolean;readPositionTrusses:boolean}>) => {
 try {
  const {file,readPanelRecords,readRigRecords,readRoofRecords,readPositionTrusses}=data;
  const scene = await readVwxScene(file, percent => self.postMessage({type:'progress',percent}),{readPanelRecords,readRigRecords,readRoofRecords,readPositionTrusses});
  self.postMessage({type:'done',scene});
 } catch(error) {
  self.postMessage({type:'error',message:error instanceof Error ? error.message : 'Nepavyko nuskaityti VWX failo.'});
 }
};
