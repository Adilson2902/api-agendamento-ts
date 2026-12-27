// Com o serviço local em execução, rode node check-health.cjs [porta].
const http = require("node:http");
const assert = require("node:assert/strict");
const port = Number(process.argv[2] || process.env.PORT || 5000);
const request = http.get({ hostname: "127.0.0.1", port, path: "/healthz" }, response => {
  let data = "";
  response.setEncoding("utf8");
  response.on("data", chunk => { data += chunk; });
  response.on("end", () => {
    assert.equal(response.statusCode, 200);
    assert.equal(JSON.parse(data).status, "ok");
    console.log("Servidor HTTP ativo em localhost:" + port);
  });
});
request.setTimeout(4000, () => request.destroy(new Error("Tempo de resposta excedido.")));
request.on("error", error => {
  console.error(error.message);
  process.exitCode = 1;
});
