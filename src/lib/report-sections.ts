export const reportSections = [
 {id:'overview',label:'Ekranų išdėstymas ir parametrai'},
 {id:'equipment',label:'Įranga, jos tiekimas ir jungtys'},
 {id:'mounting',label:'Riggingas, ekranų kabinimas ir taškų apkrovos'},
 {id:'powerDistribution',label:'Maitinimo paskirstymas'},
 {id:'signalDrawing',label:'Signalo komutacijos brėžinys'},
 {id:'powerDrawing',label:'Maitinimo komutacijos brėžinys'}
] as const;

export type ReportSection = typeof reportSections[number]['id'];
export type ReportSelection = 'all' | 'firstPage' | readonly ReportSection[];
