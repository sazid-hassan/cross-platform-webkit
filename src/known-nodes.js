// Which DOM nodes a DevTools window actually holds, read from the messages sent
// to it. chobitsu's own bookkeeping cannot tell: it numbers nodes that DevTools
// never received, and it outlives a DevTools window.
function knownNodes() {
  const ids = new Set();
  const opened = new Set(); // nodes whose children DevTools has

  const add = (node) => {
    ids.add(node.nodeId);
    if (!node.children) return;
    opened.add(node.nodeId);
    node.children.forEach(add);
  };

  function read({ method, params, result }) {
    if (result?.root) { // a fresh document: forget everything
      ids.clear();
      opened.clear();
      add(result.root);
    } else if (method === 'DOM.setChildNodes') {
      opened.add(params.parentId);
      params.nodes.forEach(add);
    } else if (method === 'DOM.childNodeInserted' && opened.has(params.parentNodeId)) {
      add(params.node); // DevTools drops inserts under nodes it has not opened
    }
  }

  return { read, ids };
}

module.exports = { knownNodes };
