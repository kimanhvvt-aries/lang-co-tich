const {handler} = require('../netlify/functions/accounts.cjs');
module.exports = async (req,res) => {
 const result = await handler({httpMethod:req.method,headers:req.headers,body:typeof req.body==='string'?req.body:JSON.stringify(req.body??{})});
 for(const [k,v] of Object.entries(result.headers||{})) res.setHeader(k,v);
 res.status(result.statusCode).send(result.body);
};
