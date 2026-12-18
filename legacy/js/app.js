// --- Global State & Configuration ---
const API_BASE_URL = 'http://localhost/hacknexus/api/'; 
let currentUserRole = localStorage.getItem('userRole') || 'guest';
let currentUserName = localStorage.getItem('userName') || 'Guest';

// --- Utility Functions ---

function updateUIForRole(role, name) {
    currentUserRole = role;
    currentUserName = name;
    
    // 1. Update User Name in Nav
    document.getElementById('user-name').textContent = name;

    // 2. Control Navigation Visibility (Secure Routing)
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('text-indigo-600', 'font-bold');
    });

    document.querySelectorAll('.team-link, .participant-link, .admin-link, .judge-link').forEach(link => {
        link.classList.add('hidden');
    });

    if (role === 'participant') {
        document.querySelectorAll('.team-link, .participant-link').forEach(link => link.classList.remove('hidden'));
    } else if (role === 'judge') {
        document.querySelectorAll('.judge-link').forEach(link => link.classList.remove('hidden'));
    } else if (role === 'admin') {
        document.querySelectorAll('.participant-link, .admin-link').forEach(link => link.classList.remove('hidden'));
    }
    
    const regButton = document.querySelector('[onclick="showPage(\'registration\')"]');
    if (regButton) {
        regButton.style.display = (role === 'guest' || role === 'viewer') ? 'block' : 'none';
    }
}

function showPage(pageId) {
    const pages = document.querySelectorAll('.page');
    pages.forEach(page => page.classList.remove('active'));
    
    document.getElementById(pageId).classList.add('active');
    
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => link.classList.remove('text-indigo-600', 'font-bold'));
    
    const activeNavs = document.querySelectorAll(`.nav-link[onclick="showPage('${pageId}')"]`);
    activeNavs.forEach(nav => nav.classList.add('text-indigo-600', 'font-bold'));
    
    document.getElementById('mobile-menu').classList.add('hidden');
}

function toggleFaq(element) {
    const answer = element.nextElementSibling;
    answer.classList.toggle('hidden');
    const icon = element.querySelector('i');
    icon.classList.toggle('fa-chevron-down');
    icon.classList.toggle('fa-chevron-up');
}


// --- Modal Handlers ---

function showWelcomeModal() {
    document.getElementById('welcome-modal').style.display = 'flex';
}

function selectRole(role) {
    document.getElementById('welcome-modal').style.display = 'none';
    
    document.getElementById('reg-role-hidden').value = role; 
    
    document.getElementById('participant-fields').style.display = role === 'participant' ? 'block' : 'none';
    document.getElementById('admin-fields').style.display = 'none';

    showRegistrationForm();
}

function showAdminRegistration() {
    hideLoginForm(); 
    
    document.getElementById('reg-role-hidden').value = 'admin'; 
    
    document.getElementById('participant-fields').style.display = 'none';
    document.getElementById('admin-fields').style.display = 'block';

    showRegistrationForm();
}

function showRegistrationForm() {
    const registrationModal = document.getElementById('registration-modal');
    registrationModal.style.display = 'flex';
    
    const role = document.getElementById('reg-role-hidden').value;
    const registrationTitle = document.getElementById('registration-title');

    if (role === 'admin') {
        registrationTitle.textContent = 'Admin Registration (Requires Access Code)';
    } else if (role === 'participant' || role === 'viewer') {
        registrationTitle.textContent = `Create Your Account as a ${role.charAt(0).toUpperCase() + role.slice(1)}`;
    }
    
    if (role === 'participant') {
      const teamPreference = document.getElementsByName('team-preference');
      const createTeamFields = document.getElementById('create-team-fields');
      
      for (const radio of teamPreference) {
        radio.onchange = function() {
          createTeamFields.style.display = this.value === 'create' ? 'block' : 'none';
        };
      }
      createTeamFields.style.display = document.querySelector('input[name="team-preference"]:checked').value === 'create' ? 'block' : 'none';
    }
}
  
function hideRegistrationForm() {
    document.getElementById('registration-modal').style.display = 'none';
}

function showLoginForm() {
    document.getElementById('welcome-modal').style.display = 'none';
    document.getElementById('login-modal').style.display = 'flex';
}
  
function hideLoginForm() {
    document.getElementById('login-modal').style.display = 'none';
}

// --- Judging Functions ---

function showJudgingModal(projectName) {
    document.getElementById('project-name').textContent = projectName;
    const teamName = projectName.split(' - ')[0]; 
    document.getElementById('team-name-modal').textContent = teamName;

    document.getElementById('repo-link').href = `https://github.com/hacknexus/${teamName.replace(/\s/g, '')}`;
    document.getElementById('demo-link').href = `https://youtube.com/watch?v=demo-${teamName.replace(/\s/g, '')}`;

    document.getElementById('judging-modal').style.display = 'flex';
    
    document.querySelectorAll('.score-slider').forEach(slider => {
      slider.oninput = null; 
      slider.oninput = function() {
        const parent = this.closest('.criteria-item');
        let display = parent.querySelector('.current-score-display');
        if (!display) {
          display = document.createElement('span');
          display.className = 'current-score-display ml-2 font-bold text-indigo-600';
          parent.querySelector('label').appendChild(display);
        }
        display.textContent = `(${this.value}/5)`;
      };
      slider.oninput();
    });
}

function hideJudgingModal() {
    document.getElementById('judging-modal').style.display = 'none';
}

function viewScoreDetails(projectName) {
    Swal.fire({
      icon: 'info',
      title: 'Scoring Details (Mock)',
      html: `
        <p class="text-left text-gray-600">Scores submitted for **${projectName}**:</p>
        <ul class="list-disc pl-5 mt-2 text-left">
          <li>Technical: 5/5</li>
          <li>Creativity: 4/5</li>
          <li>Impact: 4/5</li>
          <li>Design: 4/5</li>
        </ul>
        <p class="mt-4 text-left font-medium">Total Score: 4.25/5</p>
      `,
      confirmButtonText: 'Close',
      confirmButtonColor: '#4f46e5'
    });
}

// --- AJAX Form Handlers (Connecting to PHP API) ---

async function handleRegistration(e) {
    e.preventDefault();
    
    const formData = new FormData(this);
    const data = Object.fromEntries(formData);
    const is_admin_reg = data.role === 'admin';
    
    const endpoint = is_admin_reg ? 'admin_register.php' : 'register.php';

    // *** MOCK: Replace the next 3 lines with actual fetch call if running locally ***
    console.log(`Sending data to ${API_BASE_URL + endpoint}:`, data);
    // return; // Uncomment to stop here for testing
    // ******************************************************************************

    // --- Start Actual Fetch (Uncomment below and remove mock above to enable PHP) ---
    // try {
    //     const response = await fetch(API_BASE_URL + endpoint, {
    //         method: 'POST',
    //         headers: { 'Content-Type': 'application/json' },
    //         body: JSON.stringify(data)
    //     });
    //     const result = await response.json();
    // ---------------------------------------------------------------------------------

    // *** MOCK RESPONSE FOR TESTING WITHOUT PHP ***
    const result = {
        success: true,
        message: is_admin_reg ? 'Admin account created successfully!' : 'Account created successfully!',
        user_role: data.role,
        user_name: data.first_name
    };
    // ********************************************

    if (result.success) {
        Swal.fire({
            icon: 'success',
            title: 'Success!',
            text: result.message,
            confirmButtonColor: '#4f46e5'
        }).then(() => {
            hideRegistrationForm();
            updateUIForRole(result.user_role, result.user_name); 
            localStorage.setItem('userRole', result.user_role);
            localStorage.setItem('userName', result.user_name);
            showPage('home');
        });
    } else {
        Swal.fire('Error', result.message, 'error');
    }

    // --- End Actual Fetch (Uncommented catch block) ---
    // } catch (error) {
    //     console.error('Registration Fetch error:', error);
    //     Swal.fire('Error', 'Could not connect to the server. Check your XAMPP/PHP setup.', 'error');
    // }
}

async function handleLogin(e) {
    e.preventDefault();
    
    const formData = new FormData(this);
    const data = Object.fromEntries(formData);
    
    // *** MOCK: Replace the next 3 lines with actual fetch call if running locally ***
    console.log(`Sending login data to ${API_BASE_URL}login.php:`, data);
    // return; // Uncomment to stop here for testing
    // ******************************************************************************

    // --- Start Actual Fetch (Uncomment below and remove mock above to enable PHP) ---
    // try {
    //     const response = await fetch(API_BASE_URL + 'login.php', {
    //         method: 'POST',
    //         headers: { 'Content-Type': 'application/json' },
    //         body: JSON.stringify(data)
    //     });
    //     const result = await response.json();
    // ---------------------------------------------------------------------------------

    // *** MOCK RESPONSE FOR TESTING WITHOUT PHP (Use 'pass' for any mock user) ***
    let mockRole = 'guest';
    let mockName = 'Guest';

    if (data.email === 'admin@hacknexus.com' && data.password === 'pass') {
        mockRole = 'admin';
        mockName = 'Admin User';
    } else if (data.email === 'judge@hacknexus.com' && data.password === 'pass') {
        mockRole = 'judge';
        mockName = 'Judge Smith';
    } else if (data.email === 'user@example.com' && data.password === 'pass') {
        mockRole = 'participant';
        mockName = 'Alex Doe';
    } else {
        Swal.fire('Login Failed', 'Invalid email or password.', 'error');
        return;
    }
    const result = { success: true, user_role: mockRole, user_name: mockName, message: 'Login successful!' };
    // ********************************************

    if (result.success) {
        Swal.fire({
            icon: 'success',
            title: 'Login Successful!',
            text: `Welcome back, ${result.user_name}! Logged in as ${result.user_role}.`,
            confirmButtonColor: '#4f46e5'
        }).then(() => {
            hideLoginForm();
            updateUIForRole(result.user_role, result.user_name);
            localStorage.setItem('userRole', result.user_role);
            localStorage.setItem('userName', result.user_name);
            showPage('home');
        });
    } else {
        Swal.fire('Login Failed', result.message, 'error');
    }

    // --- End Actual Fetch (Uncommented catch block) ---
    // } catch (error) {
    //     console.error('Login Fetch error:', error);
    //     Swal.fire('Error', 'Could not connect to the server. Check your XAMPP/PHP setup.', 'error');
    // }
}


// Mock for Score Submission
document.getElementById('scoring-form').addEventListener('submit', function(e) {
    e.preventDefault();
    
    const formData = new FormData(this);
    const data = Object.fromEntries(formData);
    data.project_name = document.getElementById('project-name').textContent;

    // TODO: Implement fetch to a score_submission.php endpoint
    console.log('Score Submission (MOCK):', data);

    Swal.fire({
      icon: 'success',
      title: 'Score Submitted!',
      text: `Your scores for "${data.project_name}" have been recorded.`,
      confirmButtonColor: '#4f46e5'
    }).then(() => {
        hideJudgingModal();
        showPage('judging'); 
    });
});


// --- Initial Setup on Page Load ---

document.addEventListener('DOMContentLoaded', () => {
    // Attach form handlers
    document.getElementById('registration-form').addEventListener('submit', handleRegistration);
    document.getElementById('login-form').addEventListener('submit', handleLogin);

    // ... (inside DOMContentLoaded block)

    // Activate the Countdown Timer (INSERT THIS LINE)
    startCountdown(); 

    // ... (Dark Mode and Mobile Menu Logic) ...

    // Set initial role/name based on localStorage or default
    updateUIForRole(currentUserRole, currentUserName);
    showPage('home'); 

    if (currentUserRole === 'guest') {
        showWelcomeModal();
    }
    
    // Dark Mode Toggle Logic
    document.getElementById('dark-mode-toggle').addEventListener('click', function() {
        document.body.classList.toggle('dark-mode');
        const isDark = document.body.classList.contains('dark-mode');
        this.querySelector('i').className = isDark ? 'fas fa-sun text-yellow-500' : 'fas fa-moon text-gray-600';
        localStorage.setItem('darkMode', isDark);
    });
    
    if (localStorage.getItem('darkMode') === 'true') {
        document.body.classList.add('dark-mode');
        document.getElementById('dark-mode-toggle').querySelector('i').className = 'fas fa-sun text-yellow-500';
    }

    document.getElementById('mobile-menu-btn').addEventListener('click', function() {
        document.getElementById('mobile-menu').classList.toggle('hidden');
    });

    // NOTE: Implement real Countdown Timer Logic here

    // --- New Countdown Timer Logic (IST Adjusted) ---

function startCountdown() {
    // Target Hackathon Start Time: June 20, 2025, 10:00 AM EDT.
    // Converted to UTC: 10:00 AM EDT (UTC-4) = 14:00 (2 PM) UTC.
    const targetUTCDate = new Date('October 20, 2025 14:00:00 UTC');
    const countDownDate = targetUTCDate.getTime();

    // Update the count down every 1 second
    const x = setInterval(function() {

        // Get today's local time (which will be IST in your lab environment)
        const now = new Date().getTime();

        // Find the distance (remaining milliseconds)
        const distance = countDownDate - now;

        // Time calculations for days, hours, minutes and seconds
        const days = Math.floor(distance / (1000 * 60 * 60 * 24));
        const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((distance % (1000 * 60)) / 1000);
        
        // Output the result in elements, ensuring two digits (padStart)
        document.getElementById("days-count").innerHTML = days.toString().padStart(2, '0');
        document.getElementById("hours-count").innerHTML = hours.toString().padStart(2, '0');
        document.getElementById("minutes-count").innerHTML = minutes.toString().padStart(2, '0');
        document.getElementById("seconds-count").innerHTML = seconds.toString().padStart(2, '0');

        // If the count down is finished
        if (distance < 0) {
            clearInterval(x);
            document.getElementById("days-count").innerHTML = "00";
            document.getElementById("hours-count").innerHTML = "00";
            document.getElementById("minutes-count").innerHTML = "00";
            document.getElementById("seconds-count").innerHTML = "00";
            
            const countdownEl = document.querySelector('.bg-white.rounded-lg.shadow-md.p-6');
            if (countdownEl) {
                // Update the title to reflect the event is live
                countdownEl.querySelector('h2').textContent = "Hackathon is LIVE!";
            }
        }
    }, 1000);
}
});