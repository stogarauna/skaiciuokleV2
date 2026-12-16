import type {jsPDF} from 'jspdf';
import type {Screen} from './project.ts';
import {physicalPanelNumber, type SignalOutputPart} from './signal-output.ts';
import {cellCenterX, type Cell, type RouteMap} from './signal.ts';

type RGB = [number, number, number];
type Drawing = {x: number; y: number; cellWidth: number; cellHeight: number};
type PartContext = {original: Screen; part: SignalOutputPart};

const colors: RGB[] = [
 [0, 110, 112], [154, 73, 0], [35, 82, 162], [147, 45, 100],
 [75, 106, 21], [98, 61, 155], [156, 49, 43], [23, 101, 143]
];
const portColor = (number: number) => colors[(number - 1) % colors.length];

export function drawRouteMap(doc: jsPDF, screen: Screen, plan: RouteMap, drawing: Drawing,
 numbering?: PartContext, circuitPrefix = 'P', detail:'full'|'overview'='full') {
 const {x, y, cellWidth, cellHeight} = drawing;
 const cellSize = Math.min(cellWidth, cellHeight);
 const stroke = Math.min(0.55, cellSize * 0.075);
 const original = numbering?.original ?? screen;
 const origin = numbering?.part ?? {column:0,row:0};
 const center = (cell: Cell) => ({
  x: x + cellCenterX(cell) * cellWidth,
  y: y + (cell.r + 0.56) * cellHeight
 });

 function drawCells(cells: Cell[], color: RGB) {
  const fill = color.map(channel => Math.round(255 * 0.86 + channel * 0.14)) as RGB;
  doc.setFillColor(...fill);
  doc.setDrawColor(...color);
  doc.setLineWidth(Math.min(0.15, cellSize * 0.045));
  for (const cell of cells) {
   const left = x + cell.c * cellWidth;
   const top = y + cell.r * cellHeight;
   doc.rect(left, top, (cell.span??1) * cellWidth, cellHeight, 'FD');
  }
  if (cellSize < 3.5 || detail==='overview') return;
  doc.setTextColor(48, 60, 70);
  doc.setFontSize(Math.min(7, cellSize * 0.9));
  for (const cell of cells) {
   const number = physicalPanelNumber(original,origin,cell);
   doc.text(String(number), x + (cell.c + 0.13) * cellWidth, y + (cell.r + 0.24) * cellHeight);
  }
 }

 const assigned = new Set(plan.ports.flatMap(port => port.cells.map(({c,r}) => `${c},${r}`)));
 drawCells(plan.cells.filter(({c,r}) => !assigned.has(`${c},${r}`)), circuitPrefix === 'M' ? [133, 141, 150] : [68, 130, 133]);
 for (const port of plan.ports) drawCells(port.cells, portColor(port.number));
 for (const port of plan.ports) {
  const color = portColor(port.number);
  doc.setDrawColor(...color);
  doc.setFillColor(...color);
  doc.setLineWidth(stroke);
  for (let i = 1; i < port.cells.length; i++) {
   const start = center(port.cells[i - 1]);
   const end = center(port.cells[i]);
   doc.line(start.x, start.y, end.x, end.y);
   if (cellSize < 2 || detail==='overview') continue;
   const length = Math.hypot(end.x - start.x, end.y - start.y);
   const dx = (end.x - start.x) / length;
   const dy = (end.y - start.y) / length;
   const arrow = Math.min(1.35, cellSize * 0.19);
   const midX = (start.x + end.x) / 2;
   const midY = (start.y + end.y) / 2;
   doc.triangle(
    midX + dx * arrow, midY + dy * arrow,
    midX - dx * arrow - dy * arrow * 0.65, midY - dy * arrow + dx * arrow * 0.65,
    midX - dx * arrow + dy * arrow * 0.65, midY - dy * arrow - dx * arrow * 0.65,
    'F'
   );
  }
  const start = center(port.cells[0]);
  if(detail==='overview'){
   doc.circle(start.x,start.y,Math.min(cellSize*.18,.8),'F');
   continue;
  }
  const label = `${circuitPrefix}${port.number}`;
  doc.setFontSize(Math.min(8, cellSize * 1.35));
  const badgeWidth = doc.getTextWidth(label) + cellSize * 0.18;
  const badgeHeight = Math.min(4.3, cellSize * 0.56);
  if (cellSize >= 3 && badgeWidth < (port.cells[0].span??1) * cellWidth * 0.92) {
   doc.roundedRect(start.x - badgeWidth / 2, start.y - badgeHeight / 2, badgeWidth, badgeHeight, 0.5, 0.5, 'F');
   doc.setTextColor(255, 255, 255);
   doc.text(label, start.x, start.y, {align: 'center', baseline: 'middle'});
  } else {
   doc.circle(start.x, start.y, Math.min(cellSize * 0.18, 0.8), 'F');
  }
  if(circuitPrefix==='P' && port.cells.length>1){
   const last=port.cells[port.cells.length-1];
   const end=center(last);
   const backup='B'+port.number;
   const w=doc.getTextWidth(backup)+cellSize*.18;
   doc.setFillColor(255,255,255);
   doc.setLineWidth(Math.min(.25,cellSize*.065));
   if(cellSize>=3 && w<(last.span??1)*cellWidth*.92){
    doc.roundedRect(end.x-w/2,end.y-badgeHeight/2,w,badgeHeight,.5,.5,'FD');
    doc.setTextColor(...color);
    doc.text(backup,end.x,end.y,{align:'center',baseline:'middle'});
   }else doc.circle(end.x,end.y,Math.min(cellSize*.18,.8),'FD');
  }
 }
}
