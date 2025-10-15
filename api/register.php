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
$role = $input['role'] ?? 'viewer'; 

if (empty($email) || empty($password)) {
    echo json_encode(['success' => false, 'message' => 'Email and Password are required.']);
    exit;
}

if ($role !== 'participant' && $role !== 'viewer') {
    echo json_encode(['success' => false, 'message' => 'Invalid role for public registration.']);
    exit;
}

$password_hash = password_hash($password, PASSWORD_DEFAULT);

try {
    $stmt = $pdo->prepare("INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)");
    $stmt->execute([$first_name, $last_name, $email, $password_hash, $role]);
    
    $user_id = $pdo->lastInsertId();

    // Handle Participant-specific actions (Team Creation/Join)
    if ($role === 'participant' && ($input['team-preference'] ?? '') === 'create') {
        $team_name = $input['team_name'] ?? 'Team ' . $user_id;
        $team_description = $input['team_description'] ?? 'A new team for CodeCraft 2025.';

        $stmt = $pdo->prepare("INSERT INTO teams (team_name, description, leader_id) VALUES (?, ?, ?)");
        $stmt->execute([$team_name, $team_description, $user_id]);
        $team_id = $pdo->lastInsertId();

        $stmt = $pdo->prepare("INSERT INTO team_members (team_id, user_id) VALUES (?, ?)");
        $stmt->execute([$team_id, $user_id]);
    }

    echo json_encode([
        'success' => true, 
        'message' => 'Account created successfully!', 
        'user_role' => $role,
        'user_name' => $first_name
    ]);

} catch (PDOException $e) {
    if ($e->getCode() == '23000') {
        echo json_encode(['success' => false, 'message' => 'This email is already registered.']);
    } else {
        echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    }
}
?>