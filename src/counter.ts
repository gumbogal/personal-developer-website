// Set up the demo button so each click increases and displays its count.
export function setupCounter(element: HTMLButtonElement) {
  let counter = 0

  // Keep the stored number and the button label in sync.
  const setCounter = (count: number) => {
    counter = count
    element.innerHTML = `Count is ${counter}`
  }
  element.addEventListener('click', () => setCounter(counter + 1))
  setCounter(0)
}
