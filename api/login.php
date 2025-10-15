<?php
require 'db_connect.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method Not Allowed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);

$email = $input['email'] ?? '';
$password = $input['password'] ?? '';

if (empty($email) || empty($password)) {
    echo json_encode(['success' => false, 'message' => 'Please provide email and password.']);
    exit;
}

try {
    // 1. Retrieve the user record by email
    $stmt = $pdo->prepare("SELECT user_id, first_name, password_hash, role FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    if ($user && password_verify($password, $user['password_hash'])) {
        // 2. Authentication successful
        echo json_encode([
            'success' => true,
            'message' => 'Login successful!',
            'user_id' => $user['user_id'],
            'user_role' => $user['role'],
            'user_name' => $user['first_name']
        ]);
    } else {
        // 3. Authentication failed
        echo json_encode(['success' => false, 'message' => 'Invalid email or password.']);
    }

} catch (PDOException $e) {
    echo json_encode(['success' => false, 'message' => 'Database connection error.']);
}
?>