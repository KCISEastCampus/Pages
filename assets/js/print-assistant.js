(() => {
  function initPrintAssistant() {
    const assistant = document.getElementById('print-assistant');
    if (!assistant) return;

    const options = assistant.querySelector('#print-options');
    const guides = assistant.querySelectorAll('[data-building]');
    if (!options || !guides.length) return;

    // The two radio groups are also the state restored by the language switcher.
    function showStep() {
      const building = options.querySelector('input[name="print-building"]:checked');
      const stage = options.querySelector('input[name="print-stage"]:checked');
      if (!building || !stage) return;

      for (const guide of guides) {
        guide.hidden = guide.dataset.building !== building.value;
        for (const step of guide.querySelectorAll('[data-stage]')) {
          step.hidden = guide.hidden || step.dataset.stage !== stage.value;
        }
      }
      options.hidden = false;
    }

    assistant.addEventListener('change', showStep);
    // Keep the selected building in sync when a direct link opens in another tab.
    for (const link of document.querySelectorAll('a[data-print-building]')) {
      const radio = options.querySelector(`input[name="print-building"][value="${link.dataset.printBuilding}"]`);
      if (!radio) continue;
      link.addEventListener('click', () => {
        radio.checked = true;
        showStep();
      });
    }
    showStep();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPrintAssistant);
  } else {
    initPrintAssistant();
  }
})();
