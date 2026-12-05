const fastify = require('fastify')();

fastify.get('/ping', async () => {
  return { pong: true };
});

fastify.listen({ port: 8080 });

