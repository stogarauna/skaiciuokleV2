type Size={width:number;height:number};
type Point={x:number;y:number};
export type Camera=Point & {scale:number};
export function fitMap(port:Size,box:Size & Point,dpr=1):Camera {
 const scale=Math.min(32/dpr,port.width/box.width,port.height/box.height);
 return {scale,x:(port.width-box.width*scale)/2-box.x*scale,y:(port.height-box.height*scale)/2-box.y*scale};
}
export function zoomMap(cam:Camera,at:Point,next:number,dpr=1):Camera {
 const scale=Math.max(.01/dpr,Math.min(32/dpr,next)),ratio=scale/cam.scale;
 return {scale,x:at.x-(at.x-cam.x)*ratio,y:at.y-(at.y-cam.y)*ratio};
}
export function visibleBox(cam:Camera,port:Size){
 return {x:-cam.x/cam.scale,y:-cam.y/cam.scale,width:port.width/cam.scale,height:port.height/cam.scale};
}
export function intersects(a:Size & Point,b:Size & Point){
 return a.x<b.x+b.width && a.y<b.y+b.height && a.x+a.width>b.x && a.y+a.height>b.y;
}
