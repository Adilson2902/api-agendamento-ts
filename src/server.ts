import 'dotenv/config';
import * as express from 'express';
import * as  cors from 'cors'
import routes from './routes';

const rawPort = (process.env.PORT || '').trim();
const port = rawPort === '' ? 5000 : Number(rawPort);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('PORT deve ser um número inteiro entre 0 e 65535.');
}

const app = express();

app.get('/healthz', (_request, response) => {
  response.set('Cache-Control', 'no-store');
  response.status(200).json({ status: 'ok' });
});

app.use(express.json());
app.use((err: { type?: string }, _req: import('express').Request,
  res: import('express').Response, next: import('express').NextFunction) => {
  if (err && err.type === 'entity.parse.failed' && !res.headersSent) {
    res.status(400).json({ status: 'error', message: 'JSON inválido.' });
    return;
  }
  next(err);
});
app.use(express.urlencoded({extended:false}));
app.use(cors());

app.use(routes);

app.listen(port, () => {
  console.log(`Servidor na porta ${port}`);
});
