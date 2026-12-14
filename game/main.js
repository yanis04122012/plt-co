"use strict";
/* PLT CO — contenu chargé par le launcher.
   Pour publier une nouvelle version : modifier ce fichier (ou en ajouter),
   lister les fichiers dans manifest.json et incrémenter "version". */
(function () {
  window.PLT_GAME = {
    version: "1.0.0",
    mount(root) {
      root.innerHTML = "";
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "width:100%;height:100%;display:block";
      root.appendChild(canvas);
      const ctx = canvas.getContext("2d");
      const exit = document.createElement("button");
      exit.textContent = "✕ Quitter";
      exit.style.cssText = "position:fixed;top:16px;right:16px;z-index:110;padding:8px 14px;border-radius:8px;border:1px solid #2e3950;background:#1a2130;color:#e8ecf4;cursor:pointer";
      root.appendChild(exit);
      let raf = 0;
      function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }
      function draw(t) {
        resize();
        const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        g.addColorStop(0, "#0b0e14");
        g.addColorStop(1, "#122a1f");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#39d98a";
        ctx.font = "bold 42px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("PLT CO", canvas.width / 2, canvas.height / 2 - 10);
        ctx.fillStyle = "#93a0b8";
        ctx.font = "16px 'Segoe UI', sans-serif";
        ctx.fillText("Contenu v" + window.PLT_GAME.version + " chargé par le launcher", canvas.width / 2, canvas.height / 2 + 24);
        const pulse = 8 + Math.sin(t / 400) * 5;
        ctx.strokeStyle = "#39d98a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2 + 80, pulse, 0, Math.PI * 2);
        ctx.stroke();
        raf = requestAnimationFrame(draw);
      }
      raf = requestAnimationFrame(draw);
      exit.addEventListener("click", () => {
        cancelAnimationFrame(raf);
        root.classList.add("hidden");
        root.innerHTML = "";
      });
      addEventListener("resize", resize);
    },
  };
})();
