# Ferramentas locais · api-agendamento-ts

Execute na raiz com Node.js 20 ou superior. Não exige pacotes extras.

## Monitor de resposta

Com o servidor em execução, use a porta configurada ou a padrão 5000. A rota medida é `/healthz`. O monitor consulta apenas o loopback. Uma resposta válida do processo não garante acesso às dependências. 

```sh
node check-health.cjs --help
node check-health.cjs --contagem=5 --aguardar=3000 --intervalo=500 --detalhes
node check-health.cjs --contagem=10 --minimo=90 --p95=400 --json
node check-health.cjs --contagem=5 --csv
```

Os limites são exemplos ajustáveis. A mediana e o p95 usam a ordem das amostras válidas com arredondamento de posição para cima. As tentativas de repetição fazem parte da mesma amostra. A opção de espera antecede a coleta. A saída 0 indica sucesso, 1 falha de qualidade e 2 argumento ou lote inválido.

## Pré-validação de grade semanal em horários HH:mm

```sh
node local/validate.cjs --exemplo | node local/validate.cjs
node local/validate.cjs < lote.json
node --test local/local.test.cjs
```

Envie uma lista de objetos conforme o exemplo. A utilidade só confere o lote em memória. Não importa dados, não altera o contrato da API e não consulta registros existentes. Em conflitos, o primeiro item válido tem prioridade. Revise as suspeitas antes de descartar qualquer linha. As regras de conferência podem ser mais estritas que o servidor.

- Detecta clínicas repetidas no lote.
- Verifica grades úteis, de sábado e de domingo.
- Rejeita horas inexistentes e dias com horários duplicados.
- Indica horários fora de ordem.
- Sinaliza semanas inteiras sem oferta.
- Calcula a capacidade semanal para cinco dias úteis e o fim de semana.
