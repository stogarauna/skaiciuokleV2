import { readVwxScene, type VwxReadOptions } from './vwx-scene';

self.onmessage = async ({data}: MessageEvent<{file:File;options:VwxReadOptions}>) => {
 try {
  const {file,options}=data;
  const scene = await readVwxScene(file, percent => self.postMessage({type:'progress',percent}),options);
  self.postMessage({type:'done',scene});
 } catch(error) {
  self.postMessage({type:'error',message:error instanceof Error ? error.message : 'Nepavyko nuskaityti VWX failo.'});
 }
};
