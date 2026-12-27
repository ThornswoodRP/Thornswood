// Extract the production binding code for isolated plugin harnesses.
module.exports = function(front) {
  function block(first,last) {
    const a=front.indexOf(first), b=front.indexOf(last,a+first.length);
    if(a<0 || b<0) throw new Error('Missing look actions section '+first);
    return front.slice(a,b);
  }
  return {
    // The words each row says, on its own for a harness that only draws the prompt.
    labels:block('  const LOOK_LABELS = {','  let lookActionsIni = '),
    bindings:block('  const LOOK_ACTIONS = {','  function nearList() {'),
    press:block('  function lookActionPress(e) {',"  sp.on('buttonEvent', guard('keys', (e) => {")
  };
};
