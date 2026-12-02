(function () {
  async function speak(text) {
    if (!text) return;
    try {
      var response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text })
      });
      if (!response.ok) throw new Error("tts");
      var url = URL.createObjectURL(await response.blob());
      var audio = new Audio(url);
      await new Promise(function (resolve) {
        var done = false;
        function finish() { if (done) return; done = true; URL.revokeObjectURL(url); resolve(); }
        audio.onended = finish;
        audio.onerror = finish;
        audio.play().then(function () {}, finish);
        setTimeout(finish, 18000);
      });
    } catch (error) {
      await new Promise(function (resolve) { setTimeout(resolve, Math.min(6000, 800 + text.length * 50)); });
    }
  }
  window.VerityIntroVoice = { speak: speak };
})();
