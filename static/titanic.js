// titanic.js - FIXED VERSION
const WORKSHOP_NAME = 'titanic';
let completedModules = new Set();
let certificateModal;

// Load progress from server
async function loadProgress() {
    console.log('Loading progress from server...');

    try {
        const response = await fetch(`/api/workshop/progress/${WORKSHOP_NAME}`);
        const data = await response.json();
        console.log('Progress data received:', data);

        completedModules = new Set(data.completed_modules || []);
        updateUI();

        return data;
    } catch (error) {
        console.error('Error loading progress:', error);
        return null;
    }
}

// Complete a module
async function completeModule(moduleNumber) {
    console.log(`Completing module ${moduleNumber}...`);

    try {
        const response = await fetch('/api/workshop/progress/complete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                workshop_name: WORKSHOP_NAME,
                module_number: moduleNumber
            })
        });

        const data = await response.json();
        console.log('Complete module response:', data);

        if (data.success) {
            completedModules.add(moduleNumber);
            updateUI();

            // Show certificate notification if all modules complete
            if (data.all_modules_completed) {
                showCertificateNotification();
            }
        }

        return data;
    } catch (error) {
        console.error('Error completing module:', error);
        return null;
    }
}

// Update UI based on progress
function updateUI() {
    console.log('Updating UI with modules:', Array.from(completedModules));

    const totalModules = 6;
    const completionPercent = (completedModules.size / totalModules) * 100;

    // Update percentage display
    const percentEl = document.querySelector('.completion-percent');
    if (percentEl) {
        percentEl.textContent = `${Math.round(completionPercent)}%`;
    }

    // Update progress bar
    const progressBar = document.getElementById('progressBar');
    if (progressBar) {
        progressBar.style.width = `${completionPercent}%`;
    }

    // Update module icons
    for (let i = 1; i <= 6; i++) {
        const moduleItem = document.querySelector(`.progress-item[data-module="${i}"]`);
        if (moduleItem) {
            const icon = moduleItem.querySelector('.progress-icon');
            if (completedModules.has(i)) {
                icon.textContent = '✓';
                moduleItem.classList.add('completed');
            } else {
                icon.textContent = '○';
                moduleItem.classList.remove('completed');
            }
        }
    }

    // Update certificate status - THIS IS THE KEY FIX
    updateCertificateStatus();
}

// Separate function to update certificate status
function updateCertificateStatus() {
    const statusText = document.getElementById('certificate-status');
    const certLink = document.querySelector('.certificate-download');

    if (completedModules.size === 6) {
        console.log('ALL MODULES COMPLETE! Enabling certificate...');

        if (certLink) {
            certLink.classList.remove('disabled');
            certLink.style.opacity = '1';
            certLink.style.cursor = 'pointer';
            certLink.style.pointerEvents = 'auto';
        }

        if (statusText) {
            statusText.textContent = 'Click to generate your certificate';
            statusText.style.color = '#4CAF50';
            statusText.style.fontWeight = 'bold';
        }
    } else {
        const remaining = 6 - completedModules.size;

        if (certLink) {
            certLink.classList.add('disabled');
            certLink.style.opacity = '0.5';
            certLink.style.cursor = 'not-allowed';
            certLink.style.pointerEvents = 'none';
        }

        if (statusText) {
            statusText.textContent = `${remaining} module${remaining > 1 ? 's' : ''} remaining`;
            statusText.style.color = '';
            statusText.style.fontWeight = '';
        }
    }
}

// Show certificate notification
function showCertificateNotification() {
    // You can implement a notification here if desired
    console.log('🎉 All modules completed! Certificate available!');
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', async function() {
    console.log('Page loaded, initializing...');

    // Load progress from server
    await loadProgress();

    // Set up checkpoint listeners for module completion
    setupCheckpointListeners();
});

// Setup listeners for checkpoint checkboxes
function setupCheckpointListeners() {
    // Add listeners to checkpoint sections to mark modules complete
    const checkpoints = document.querySelectorAll('.checkpoint');

    checkpoints.forEach((checkpoint, index) => {
        const moduleNumber = index + 1;
        const checkboxes = checkpoint.querySelectorAll('input[type="checkbox"]');

        checkboxes.forEach(checkbox => {
            checkbox.addEventListener('change', async function() {
                // Check if all checkboxes in this checkpoint are checked
                const allChecked = Array.from(checkboxes).every(cb => cb.checked);

                if (allChecked && !completedModules.has(moduleNumber)) {
                    await completeModule(moduleNumber);
                }
            });
        });
    });
}

// Placeholder functions for existing HTML onclick handlers
window.startWorkshop = function() {
    console.log('Workshop started');
    document.getElementById('quickPoll')?.classList.remove('hidden');
};

window.votePoll = function(questionNum, answer) {
    console.log(`Poll ${questionNum}: ${answer}`);
    const resultDiv = document.getElementById(`pollResult${questionNum}`);
    if (resultDiv) {
        resultDiv.classList.remove('hidden');
    }
};

window.revealAnswer = function(mythNum) {
    console.log(`Revealing truth ${mythNum}`);
    const truthDiv = document.getElementById(`truth${mythNum}`);
    if (truthDiv) {
        truthDiv.classList.remove('hidden');
    }
};

window.checkYourWork = function() {
    console.log('Checking work');
    alert('Review your findings with the instructor or compare with the solution guide!');
};

window.generateStory = function() {
    console.log('Generating story');
    const outputDiv = document.getElementById('generatedStory');
    if (outputDiv) {
        outputDiv.classList.remove('hidden');
        outputDiv.innerHTML = '<h4>Your Data Story:</h4><p>Based on your insights...</p>';
    }
};

window.toggleHelp = function() {
    const helpPanel = document.getElementById('helpPanel');
    if (helpPanel) {
        helpPanel.classList.toggle('hidden');
    }
};

window.downloadCertificate = async function() {
    console.log('Download certificate clicked');

    if (completedModules.size < 6) {
        alert('Please complete all 6 modules first!');
        return false;
    }

    // Show the certificate name modal
    const modal = new bootstrap.Modal(document.getElementById('certificateNameModal'));
    modal.show();

    return false;
};

// Certificate modal handling
document.addEventListener('DOMContentLoaded', function() {
    const fullNameInput = document.getElementById('fullName');
    const confirmNameInput = document.getElementById('confirmName');
    const nameVerification = document.getElementById('nameVerification');
    const generateBtn = document.getElementById('generateCertificateBtn');
    const nameMatchError = document.getElementById('nameMatchError');

    // Enable/disable generate button
    function checkFormValidity() {
        const fullName = fullNameInput?.value.trim() || '';
        const confirmName = confirmNameInput?.value.trim() || '';
        const isVerified = nameVerification?.checked || false;

        const namesMatch = fullName && confirmName && fullName === confirmName;
        const isValid = namesMatch && isVerified && fullName.length >= 3;

        if (generateBtn) {
            generateBtn.disabled = !isValid;
        }

        if (nameMatchError) {
            if (confirmName && !namesMatch) {
                nameMatchError.style.display = 'block';
            } else {
                nameMatchError.style.display = 'none';
            }
        }
    }

    fullNameInput?.addEventListener('input', checkFormValidity);
    confirmNameInput?.addEventListener('input', checkFormValidity);
    nameVerification?.addEventListener('change', checkFormValidity);

    // Generate certificate
    generateBtn?.addEventListener('click', async function() {
        const fullName = fullNameInput.value.trim();

        try {
            const response = await fetch('/api/workshop/certificate/generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    workshop_name: WORKSHOP_NAME,
                    verified_name: fullName
                })
            });

            const data = await response.json();

            if (data.success || data.already_issued) {
                // Close modal
                bootstrap.Modal.getInstance(document.getElementById('certificateNameModal')).hide();

                // Download certificate
                window.location.href = data.certificate_url;

                alert('Certificate generated successfully!');
            } else {
                alert('Error: ' + (data.error || 'Unknown error'));
            }
        } catch (error) {
            console.error('Error generating certificate:', error);
            alert('Failed to generate certificate. Please try again.');
        }
    });
});

/* Rest progress */
// Reset all progress (for testing/admin purposes)
async function resetProgress() {
    if (!confirm('Are you sure you want to reset ALL progress? This cannot be undone!')) {
        return;
    }

    console.log('Resetting progress...');

    try {
        const response = await fetch('/api/workshop/progress/reset', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                workshop_name: WORKSHOP_NAME
            })
        });

        const data = await response.json();
        console.log('Reset response:', data);

        if (data.success) {
            completedModules.clear();
            updateUI();
            alert('Progress reset successfully!');
            location.reload(); // Reload page to fresh state
        } else {
            alert('Error: ' + (data.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error resetting progress:', error);
        alert('Failed to reset progress: ' + error.message);
    }
}

// Make it available globally
window.resetProgress = resetProgress;
