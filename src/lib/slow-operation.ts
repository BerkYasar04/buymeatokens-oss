/** Logs a fixed operation label when a request is still waiting; never log SQL, arguments or connection URLs. */
export async function slowOperation<T>(label: string, run: () => PromiseLike<T>): Promise<T> {
  const timer = setTimeout(() => console.warn(`[database wait] ${label} has not completed after 5000ms`), 5000);
  timer.unref();
  try {
    return await run();
  } finally {
    clearTimeout(timer);
  }
}
