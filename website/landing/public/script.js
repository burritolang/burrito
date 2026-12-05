// Adds a "Copy" button to the example. Progressive enhancement: without the Clipboard API or without JavaScript the page is
// complete and the code can still be selected by hand.
(function () {
  "use strict"
  var code = document.getElementById("showcase-code")
  var head = document.querySelector("#showcase .code-head")
  if (!code || !head || !navigator.clipboard || !navigator.clipboard.writeText) return

  var button = document.createElement("button")
  button.type = "button"
  button.className = "copy"
  button.textContent = "Copy code"
  head.appendChild(button)

  var status = document.createElement("span")
  status.setAttribute("role", "status")
  status.className = "sr-only"
  head.appendChild(status)

  var timer = 0
  function show(label, message) {
    button.textContent = label
    status.textContent = message
    clearTimeout(timer)
    timer = setTimeout(function () { button.textContent = "Copy code"; status.textContent = "" }, 2000)
  }

  button.addEventListener("click", function () {
    navigator.clipboard.writeText(code.textContent).then(
      function () { show("Copied", "Code copied to the clipboard") },
      function () { show("Copy failed", "Could not copy the code") }
    )
  })
})()
