export function rememberMeasurement<T>(history:readonly T[],item:T):T[] {
 return [...history.slice(-99),item];
}

export function isMeasurementUndo(event:KeyboardEvent):boolean {
 if(event.defaultPrevented||event.isComposing||event.altKey||event.shiftKey)return false;
 if(!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='z')return false;
 const target=event.target;
 if(!(target instanceof Element))return true;
 return !target.closest('input, textarea, select, [role="textbox"]') && !(target instanceof HTMLElement && target.isContentEditable);
}
