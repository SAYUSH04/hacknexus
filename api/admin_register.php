<?php
require 'db_connect.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method Not Allowed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);

$first_name = $input['first_name'] ?? '';
$last_name = $input['last_name'] ?? '';
$email = $input['email'] ?? '';
$password = $input['password'] ?? '';
$access_code = $input['admin_code'] ?? ''; 
$role = $input['role'] ?? 'admin'; 

if (empty($email) || empty($password) || empty($access_code)) {
    echo json_encode(['success' => false, 'message' => 'All fields, including Access Code, are required.']);
    exit;
}

try {
    // 1. Check the provided Access Code against the securely stored code
    $stmt = $pdo->prepare("SELECT key_value FROM config WHERE key_name = ?");
    $stmt->execute(['admin_access_code']);
    $stored_code = $stmt->fetchColumn();

    if (!$stored_code || $access_code !== $stored_code) {
        echo json_encode(['success' => false, 'message' => 'Invalid Admin Access Code.']);
        exit;
    }
    
    // 2. Access Code is correct, proceed with Admin Registration
    $password_hash = password_hash($password, PASSWORD_DEFAULT);
    
    $stmt = $pdo->prepare("INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)");
    $stmt->execute([$first_name, $last_name, $email, $password_hash, 'admin']); 

    echo json_encode([
        'success' => true, 
        'message' => 'Admin account created successfully! You can now log in.', 
        'user_role' => 'admin',
        'user_name' => $first_name
    ]);

} catch (PDOException $e) {
    if ($e->getCode() == '23000') {
        echo json_encode(['success' => false, 'message' => 'This email is already registered.']);
    } else {
        echo json_encode(['success' => false, 'message' => 'A database error occurred during registration.']);
    }
}
?>