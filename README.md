# Agendamento e busca de clínicas

**Express · TypeScript · Firebase**

Uma API para consultar CEP, localizar clínicas e montar agendas. A definição das rotas fica separada dos controladores e das regras de criação de horários.

## Por onde começar

- [src/routes.ts](./src/routes.ts)
- [src/interface/Agendamento.ts](./src/interface/Agendamento.ts)
- [src/controller/findClinicController.ts](./src/controller/findClinicController.ts)
- [src/repositories/createAgenda.ts](./src/repositories/createAgenda.ts)

## Execução local

```bash
npm install
npm start
```

## Como conferir

Configure os serviços externos em ambiente de desenvolvimento. Com a API iniciada, `GET /` deve retornar `Api Agendamento`. Para estudar o fluxo de escrita, siga `POST /createagenda` até o repositório com dados fictícios.
