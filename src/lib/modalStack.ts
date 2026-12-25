const modalStack: symbol[] = [];

export function pushModal(id: symbol): void {
  const existingIdx = modalStack.indexOf(id);
  if (existingIdx !== -1) {
    modalStack.splice(existingIdx, 1);
  }
  modalStack.push(id);
}

export function popModal(id: symbol): void {
  const existingIdx = modalStack.indexOf(id);
  if (existingIdx !== -1) {
    modalStack.splice(existingIdx, 1);
  }
}

export function isTopModal(id: symbol): boolean {
  return modalStack.length > 0 && modalStack[modalStack.length - 1] === id;
}

export function getModalStackSize(): number {
  return modalStack.length;
}

export function clearModalStack(): void {
  modalStack.length = 0;
}
