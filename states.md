The Next.js pages stay the reader UI and still call /api/prepare and /api/coach.
Those paths now rewrite to the FastAPI service in backend/, which prepares readings and coach replies.
Local splitting is the fallback when no model key is set or the model response cannot be used.
